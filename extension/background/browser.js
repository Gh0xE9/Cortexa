(function () {
  'use strict';
  if (self.CORTEXA_BROWSER) return;

  const { L } = self.CORTEXA_COMMON;

  const DV = '1.3';
  const NET_MAX = 400;
  const LOG_MAX = 300;
  const REF_MAX = 300;
  const SHOT_MAX = 3;
  const SHOT_KEY = 'cortexa_shots';
  const IDLE_DETACH_MS = 30000;
  const FULL_PAGE_MAX_HEIGHT = 16384;

  const sessions = new Map();
  // run token -> Set(tabId) touched by that run
  const runTouches = new Map();
  const lastCursorLabel = new Map();
  let runSeq = 0;
  let listenersReady = false;
  let navListenerReady = false;

  const now = () => Date.now();
  const sleep = ms => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));
  const clip = (value, max) => {
    const text = typeof value === 'string' ? value : String(value === undefined || value === null ? '' : value);
    return text.length > max ? text.slice(0, max) + '…' : text;
  };

  function blank(tabId) {
    return {
      tabId,
      attached: false,
      external: false,
      enabled: new Set(),
      net: new Map(),
      netOrder: [],
      netLastAt: 0,
      attachedAt: 0,
      logs: [],
      dialogs: [],
      dialogPolicy: { accept: true, promptText: '' },
      refs: new Map(),
      idleTimer: null,
      failing: false,
      lastError: ''
    };
  }

  function tabInUse(tabId) {
    for (const touched of runTouches.values()) if (touched.has(tabId)) return true;
    return false;
  }

  function touch(tabId) {
    const state = sessions.get(tabId);
    if (state && state.idleTimer) {
      clearTimeout(state.idleTimer);
      state.idleTimer = null;
    }
    for (const touched of runTouches.values()) touched.add(tabId);
  }

  function beginRun() {
    runSeq += 1;
    const token = runSeq;
    runTouches.set(token, new Set());
    return token;
  }

  function canOverlay() {
    return typeof chrome !== 'undefined' &&
      chrome.scripting &&
      typeof chrome.scripting.executeScript === 'function' &&
      self.CORTEXA_PAGEFN &&
      typeof self.CORTEXA_PAGEFN.cursorControl === 'function';
  }

  function ensureNavListener() {
    if (navListenerReady) return;
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.tabs.onUpdated || typeof chrome.tabs.onUpdated.addListener !== 'function') return;
    navListenerReady = true;
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (changeInfo.status !== 'complete') return;
      if (!tabInUse(tabId)) return;
      if (tab && isInternal(tab.url)) return;
      const label = lastCursorLabel.get(tabId) || '';
      cursor(tabId, { action: 'label', label }).catch(() => { });
    });
  }

  async function cursor(tabId, payload) {
    if (!canOverlay()) return false;
    const id = Number(tabId);
    if (!Number.isFinite(id)) return false;
    const data = payload || {};
    try {
      if (data.action === 'hide') {
        if (!data.keepState) lastCursorLabel.delete(id);
      } else {
        const url = await tabUrl(id);
        if (isInternal(url)) return false;
        ensureNavListener();
        touch(id);
        if (typeof data.label === 'string' && data.label) lastCursorLabel.set(id, data.label);
      }
      await chrome.scripting.executeScript({
        target: { tabId: id },
        world: 'ISOLATED',
        func: self.CORTEXA_PAGEFN.cursorControl,
        args: [data]
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  function boxRect(box) {
    if (!box || !Number.isFinite(box.width) || !Number.isFinite(box.height)) return undefined;
    const left = Number.isFinite(box.left) ? box.left : (box.x - box.width / 2);
    const top = Number.isFinite(box.top) ? box.top : (box.y - box.height / 2);
    return { x: left, y: top, width: box.width, height: box.height };
  }

  function endRun(token) {
    const touched = runTouches.get(token);
    runTouches.delete(token);
    if (!touched) return;
    for (const tabId of touched) {
      if (tabInUse(tabId)) continue;
      cursor(tabId, { action: 'hide' }).catch(() => { });
      const state = sessions.get(tabId);
      if (!state) continue;
      if (state.idleTimer) clearTimeout(state.idleTimer);
      state.idleTimer = setTimeout(() => {
        state.idleTimer = null;
        if (tabInUse(tabId) || sessions.get(tabId) !== state) return;
        detach(tabId).catch(() => { });
      }, IDLE_DETACH_MS);
    }
  }

  function isInternal(url) {
    return !/^https?:\/\//i.test(String(url || ''));
  }

  function ensureListeners() {
    if (listenersReady) return;
    listenersReady = true;
    chrome.debugger.onEvent.addListener((source, method, params) => {
      const state = sessions.get(source.tabId);
      if (!state) return;
      try { onEvent(source.tabId, state, method, params || {}); } catch (_) { }
    });
    chrome.debugger.onDetach.addListener((source, reason) => {
      const state = sessions.get(source.tabId);
      if (!state) return;
      state.attached = false;
      state.enabled.clear();
      if (state.idleTimer) {
        clearTimeout(state.idleTimer);
        state.idleTimer = null;
      }
      if (reason === 'target_closed' || reason === 'canceled_by_user') sessions.delete(source.tabId);
    });
  }

  function onEvent(tabId, state, method, params) {
    if (method === 'Network.requestWillBeSent') {
      const id = params.requestId;
      if (!id) return;
      const request = params.request || {};
      state.netLastAt = now();
      const isNew = !state.net.has(id);
      state.net.set(id, {
        id,
        url: clip(request.url || '', 400),
        method: request.method || 'GET',
        type: params.type || '',
        startedAt: now(),
        postData: request.postData ? clip(request.postData, 1200) : '',
        requestHeaders: request.headers || {},
        status: 0,
        mime: '',
        size: 0,
        ms: 0,
        failed: ''
      });
      if (isNew) state.netOrder.push(id);
      if (state.netOrder.length > NET_MAX) {
        const drop = state.netOrder.shift();
        state.net.delete(drop);
      }
      return;
    }
    if (method === 'Network.responseReceived') {
      const record = state.net.get(params.requestId);
      if (!record) return;
      const response = params.response || {};
      record.status = Number(response.status) || 0;
      record.mime = response.mimeType || '';
      record.responseHeaders = response.headers || {};
      return;
    }
    if (method === 'Network.loadingFinished') {
      const record = state.net.get(params.requestId);
      if (!record) return;
      record.size = Number(params.encodedDataLength) || 0;
      record.ms = now() - record.startedAt;
      state.netLastAt = now();
      return;
    }
    if (method === 'Network.loadingFailed') {
      const record = state.net.get(params.requestId);
      if (!record) return;
      record.failed = params.errorText || 'failed';
      record.ms = now() - record.startedAt;
      return;
    }
    if (method === 'Runtime.consoleAPICalled') {
      pushLog(state, {
        level: String(params.type || 'log'),
        text: (params.args || []).map(renderRemote).join(' '),
        url: (params.stackTrace && params.stackTrace.callFrames && params.stackTrace.callFrames[0])
          ? params.stackTrace.callFrames[0].url : '',
        at: now()
      });
      return;
    }
    if (method === 'Runtime.exceptionThrown') {
      const detail = params.exceptionDetails || {};
      pushLog(state, {
        level: 'error',
        text: (detail.exception && (detail.exception.description || detail.exception.value)) || detail.text || '未捕获异常',
        url: detail.url || '',
        line: detail.lineNumber,
        at: now(),
        exception: true
      });
      return;
    }
    if (method === 'Log.entryAdded') {
      const entry = params.entry || {};
      pushLog(state, {
        level: entry.level || 'info',
        text: entry.text || '',
        url: entry.url || '',
        at: now()
      });
      return;
    }
    if (method === 'Page.javascriptDialogOpening') {
      const dialog = {
        type: params.type || 'alert',
        message: params.message || '',
        defaultPrompt: params.defaultPrompt || '',
        at: now(),
        handled: false
      };
      state.dialogs.push(dialog);
      if (state.dialogs.length > 30) state.dialogs.shift();
      // Only auto-handle dialogs while an agent run is actively driving this tab;
      // otherwise leave them to the user.
      if (!tabInUse(tabId)) return;
      const policy = state.dialogPolicy || { accept: true };
      chrome.debugger.sendCommand({ tabId }, 'Page.handleJavaScriptDialog', {
        accept: policy.accept !== false,
        promptText: policy.promptText || ''
      }).then(() => { dialog.handled = true; }).catch(() => { });
      return;
    }
    if (method === 'Page.frameNavigated' && params.frame && !params.frame.parentId) {
      state.refs.clear();
    }
  }

  function renderRemote(arg) {
    if (!arg) return '';
    if (arg.value !== undefined) return typeof arg.value === 'string' ? arg.value : JSON.stringify(arg.value);
    if (arg.description) return arg.description;
    if (arg.unserializableValue) return arg.unserializableValue;
    return arg.type || '';
  }

  function pushLog(state, item) {
    state.logs.push(item);
    if (state.logs.length > LOG_MAX) state.logs.shift();
  }

  async function attach(tabId) {
    ensureListeners();
    const id = Number(tabId);
    if (!Number.isFinite(id)) throw new Error(L('无效的 tabId', 'Invalid tabId'));
    let state = sessions.get(id);
    touch(id);
    if (state && state.attached) return state;
    if (!state) {
      state = blank(id);
      sessions.set(id, state);
    }
    try {
      await chrome.debugger.attach({ tabId: id }, DV);
      state.external = false;
    } catch (error) {
      const message = String((error && error.message) || '');
      if (!/already attached/i.test(message)) {
        sessions.delete(id);
        throw new Error(L('无法附加调试器：', 'Cannot attach the debugger: ') + message);
      }
      // Chrome reports "already attached" both when we still own a session (e.g. after a
      // worker restart) and when DevTools / another extension owns it. Probe to tell apart.
      try {
        await chrome.debugger.sendCommand({ tabId: id }, 'Runtime.evaluate', { expression: '1', returnByValue: true });
        state.external = false;
      } catch (_) {
        sessions.delete(id);
        throw new Error(L(
          '已有其他调试器（DevTools 或其他扩展）附加在该标签页上，请先关闭它再重试',
          'Another debugger (DevTools or another extension) is attached to this tab; close it and retry'
        ));
      }
    }
    state.attached = true;
    if (!state.attachedAt) state.attachedAt = now();
    await enableAll(id, state);
    return state;
  }

  async function enableAll(tabId, state) {
    const plan = [
      ['Page.enable', {}],
      ['Runtime.enable', {}],
      ['Network.enable', { maxPostDataSize: 65536 }],
      ['Log.enable', {}],
      ['DOM.enable', {}]
    ];
    for (const [method, params] of plan) {
      const domain = method.split('.')[0];
      if (state.enabled.has(domain)) continue;
      try {
        await chrome.debugger.sendCommand({ tabId }, method, params);
        state.enabled.add(domain);
      } catch (_) { }
    }
  }

  async function send(tabId, method, params) {
    const id = Number(tabId);
    const state = await attach(id);
    try {
      return await chrome.debugger.sendCommand({ tabId: id }, method, params || {});
    } catch (error) {
      const message = String((error && error.message) || '');
      if (/not attached|detached/i.test(message)) {
        state.attached = false;
        state.enabled.clear();
        await attach(id);
        return await chrome.debugger.sendCommand({ tabId: id }, method, params || {});
      }
      throw new Error(method + ' 失败：' + message);
    }
  }

  function describeException(details) {
    if (!details) return '未知异常';
    const exception = details.exception;
    const text = (exception && (exception.description || exception.value)) || details.text || '异常';
    const line = Number.isFinite(details.lineNumber) ? `（第 ${details.lineNumber + 1} 行）` : '';
    return clip(String(text), 600) + line;
  }

  async function evaluate(tabId, expression, options) {
    const opts = options || {};
    const result = await send(tabId, 'Runtime.evaluate', {
      expression: String(expression),
      returnByValue: true,
      awaitPromise: opts.awaitPromise !== false,
      userGesture: true,
      allowUnsafeEvalBlockedByCSP: true,
      timeout: Math.max(1000, Math.min(30000, Number(opts.timeout) || 15000))
    });
    if (result && result.exceptionDetails) throw new Error('页面执行异常：' + describeException(result.exceptionDetails));
    const remote = result && result.result;
    if (!remote) return undefined;
    if (remote.type === 'undefined') return undefined;
    if (remote.unserializableValue) return remote.unserializableValue;
    return remote.value;
  }

  async function tabUrl(tabId) {
    try {
      const tab = await chrome.tabs.get(Number(tabId));
      return tab.url || '';
    } catch (_) { return ''; }
  }

  async function guardPage(tabId) {
    const url = await tabUrl(tabId);
    if (!url) throw new Error(L('标签页不存在或已关闭', 'The tab does not exist or was closed'));
    if (isInternal(url)) throw new Error(L('当前页面是浏览器内部页面，调试器无法操作（', 'This is a browser-internal page the debugger cannot control (') + clip(url, 80) + L('）', ')'));
    return url;
  }



  const SNAPSHOT_SOURCE = `(function(){
    var MAX = __MAX__;
    var out = [];
    var SEL = 'a[href],button,input,select,textarea,summary,[role="button"],[role="link"],[role="tab"],[role="checkbox"],[role="menuitem"],[role="switch"],[onclick],[contenteditable="true"],label[for]';
    var ATTR = 'data-cortexa-ref';
    var seq = 0;
    function uniqueId(el){
      try { return el.id && el.ownerDocument.querySelectorAll('#'+CSS.escape(el.id)).length === 1; } catch (e) { return false; }
    }
    function pathOf(el){
      try {
        if (uniqueId(el)) return '#'+CSS.escape(el.id);
        var parts = [], node = el;
        while (node && node.nodeType === 1) {
          if (node !== el && uniqueId(node)) { parts.unshift('#'+CSS.escape(node.id)); break; }
          var tag = node.tagName.toLowerCase();
          var parent = node.parentElement;
          if (parent) {
            var same = Array.prototype.filter.call(parent.children, function(c){ return c.tagName === node.tagName; });
            if (same.length > 1) tag += ':nth-of-type(' + (same.indexOf(node)+1) + ')';
          }
          parts.unshift(tag);
          node = parent;
        }
        return parts.join(' > ');
      } catch (e) { return ''; }
    }
    function clearTags(doc){
      try {
        var old = doc.querySelectorAll('[' + ATTR + ']');
        for (var i = 0; i < old.length; i++) old[i].removeAttribute(ATTR);
      } catch (e) { }
    }
    function collect(doc, frameTag, frameIndex){
      var nodes;
      try { nodes = doc.querySelectorAll(SEL); } catch (e) { return; }
      for (var i = 0; i < nodes.length && out.length < MAX; i++) {
        var el = nodes[i];
        if (el.closest && el.closest('[data-cortexa-ignore]')) continue;
        var rect = el.getBoundingClientRect();
        var style = null;
        try { style = doc.defaultView.getComputedStyle(el); } catch (e) { style = null; }
        var visible = rect.width > 0 && rect.height > 0 && (!style || (style.visibility !== 'hidden' && style.display !== 'none'));
        var text = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
        seq += 1;
        var ref = 'e' + seq;
        try { el.setAttribute(ATTR, ref); } catch (e) { }
        out.push({
          ref: ref,
          tag: el.tagName.toLowerCase(),
          type: el.getAttribute('type') || '',
          id: el.id || '',
          name: el.getAttribute('name') || '',
          role: el.getAttribute('role') || '',
          text: text.slice(0, 80),
          placeholder: el.getAttribute('placeholder') || '',
          aria: el.getAttribute('aria-label') || '',
          href: el.getAttribute('href') ? String(el.getAttribute('href')).slice(0, 120) : '',
          value: (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') && typeof el.value === 'string' ? el.value.slice(0, 60) : '',
          disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',
          checked: el.checked === true,
          visible: visible,
          frame: frameTag || '',
          frameIndex: frameIndex,
          x: Math.round(rect.left + rect.width / 2),
          y: Math.round(rect.top + rect.height / 2),
          selector: pathOf(el)
        });
      }
    }
    var frames = Array.prototype.slice.call(document.querySelectorAll('iframe,frame'));
    clearTags(document);
    for (var c = 0; c < frames.length; c++) {
      try { if (frames[c].contentDocument) clearTags(frames[c].contentDocument); } catch (e) { }
    }
    collect(document, '', -1);
    for (var f = 0; f < frames.length && out.length < MAX; f++) {
      var tag = 'iframe[' + f + ']';
      try {
        var sub = frames[f].contentDocument;
        if (sub) collect(sub, tag, f);
      } catch (e) { }
    }
    return { items: out, frames: frames.length, title: document.title, url: location.href, scrolled: window.scrollY, height: document.documentElement.scrollHeight };
  })()`;

  async function snapshot(tabId, limit) {
    await guardPage(tabId);
    await cursor(tabId, { action: 'scan', label: L('正在查看页面 DOM', 'Inspecting DOM') });
    const max = Math.max(1, Math.min(REF_MAX, Number(limit) || 120));
    const data = await evaluate(tabId, SNAPSHOT_SOURCE.replace('__MAX__', String(max)), { timeout: 8000 });
    const state = await attach(Number(tabId));
    state.refs.clear();
    const items = (data && data.items) || [];
    const out = items.map(item => {
      const ref = item.ref;
      if (state.refs.size < REF_MAX) {
        state.refs.set(ref, { selector: item.selector, frame: Number.isInteger(item.frameIndex) ? item.frameIndex : -1 });
      }
      return {
        ref,
        tag: item.tag,
        type: item.type || undefined,
        text: item.text || undefined,
        name: item.name || undefined,
        id: item.id || undefined,
        placeholder: item.placeholder || undefined,
        aria: item.aria || undefined,
        href: item.href || undefined,
        value: item.value || undefined,
        role: item.role || undefined,
        disabled: item.disabled || undefined,
        checked: item.checked || undefined,
        visible: item.visible,
        frame: item.frame || undefined,
        selector: item.selector
      };
    });
    return {
      url: (data && data.url) || '',
      title: (data && data.title) || '',
      pageHeight: (data && data.height) || 0,
      scrollY: (data && data.scrolled) || 0,
      iframes: (data && data.frames) || 0,
      count: out.length,
      truncated: items.length >= max,
      items: out,
      hint: '用 ref（如 e3）或 selector 指定元素；click/type/hover 都认这两个。'
    };
  }

  // Builds a page-side expression that resolves the target element.
  // Evaluates to null, { error }, or { el, frame } where frame is the hosting <iframe> (or null).
  function finderSource(target) {
    if (target.ref) {
      const query = JSON.stringify(`[data-cortexa-ref="${target.ref}"]`);
      const preferred = Number.isInteger(target.frame) && target.frame >= 0 ? target.frame : -1;
      return `(function(){
        var q = ${query};
        if (${preferred} < 0) { var top = document.querySelector(q); if (top) return { el: top, frame: null }; }
        var frames = document.querySelectorAll('iframe,frame');
        var order = ${preferred} >= 0 ? [${preferred}] : [];
        for (var i = 0; i < frames.length; i++) if (i !== ${preferred}) order.push(i);
        for (var k = 0; k < order.length; k++) {
          var fr = frames[order[k]];
          if (!fr) continue;
          try {
            var d = fr.contentDocument;
            var hit = d && d.querySelector(q);
            if (hit) return { el: hit, frame: fr };
          } catch (e) { }
        }
        var fallback = document.querySelector(q);
        return fallback ? { el: fallback, frame: null } : null;
      })()`;
    }
    return `(function(){
      var el = null;
      try { el = document.querySelector(${JSON.stringify(target.selector)}); } catch (e) { return { error: 'selector: ' + e.message }; }
      return el ? { el: el, frame: null } : null;
    })()`;
  }

  async function resolveTarget(tabId, target) {
    const raw = String(target || '').trim();
    if (!raw) throw new Error(L('必须给 selector 或 ref', 'A selector or ref is required'));
    if (/^e\d+$/.test(raw)) {
      const state = await attach(Number(tabId));
      const saved = state.refs.get(raw);
      if (!saved) {
        throw new Error(L('ref 已失效（页面可能已变化），请重新调用 browser_snapshot', 'The ref has expired (the page may have changed); call browser_snapshot again'));
      }
      return { ref: raw, frame: saved.frame, selector: saved.selector || raw, label: saved.selector || raw };
    }
    return { ref: '', frame: -1, selector: raw, label: raw };
  }

  async function locate(tabId, target) {
    const resolved = await resolveTarget(tabId, target);
    const finder = finderSource(resolved);
    const expression = `(function(){
      var hit = ${finder};
      if (!hit) return { error: 'not_found' };
      if (hit.error) return { error: hit.error };
      var el = hit.el;
      try { el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); } catch (e) { try { el.scrollIntoView(); } catch (_) { } }
      var ox = 0, oy = 0;
      if (hit.frame) {
        try { hit.frame.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); } catch (e) { }
        var fr = hit.frame.getBoundingClientRect();
        var fs = null;
        try { fs = getComputedStyle(hit.frame); } catch (e) { fs = null; }
        ox = fr.left + (hit.frame.clientLeft || 0) + (fs ? parseFloat(fs.paddingLeft) || 0 : 0);
        oy = fr.top + (hit.frame.clientTop || 0) + (fs ? parseFloat(fs.paddingTop) || 0 : 0);
      }
      var rect = el.getBoundingClientRect();
      return {
        x: ox + rect.left + rect.width / 2,
        y: oy + rect.top + rect.height / 2,
        left: ox + rect.left,
        top: oy + rect.top,
        width: rect.width,
        height: rect.height,
        tag: el.tagName.toLowerCase(),
        inputType: el.tagName === 'INPUT' ? String(el.type || '').toLowerCase() : '',
        editable: el.isContentEditable === true,
        inFrame: !!hit.frame,
        text: (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 60),
        disabled: el.disabled === true
      };
    })()`;
    const found = await evaluate(tabId, expression, { timeout: 8000 });
    const label = resolved.label;
    if (!found || found.error === 'not_found') {
      throw new Error(resolved.ref
        ? L(`找不到元素 ${resolved.ref}（页面可能已变化），请重新调用 browser_snapshot`, `Element ${resolved.ref} not found (the page may have changed); call browser_snapshot again`)
        : L('找不到元素：', 'Element not found: ') + label);
    }
    if (found.error) throw new Error(L('选择器语法错误：', 'Invalid selector: ') + found.error);
    if (found.width <= 0 || found.height <= 0) throw new Error(L('元素不可见（尺寸为 0）：', 'Element is not visible (zero size): ') + label);
    return { ...found, selector: label, finder };
  }

  async function click(tabId, target, options) {
    await guardPage(tabId);
    const opts = options || {};
    const box = await locate(tabId, target);
    if (box.disabled) throw new Error(L('元素处于 disabled 状态，点击不会生效：', 'Element is disabled; clicking has no effect: ') + box.selector);
    const clickAction = opts.button === 'right' ? 'rightclick' : (opts.clickCount === 2 ? 'dblclick' : 'click');
    if (opts._cursor !== false) {
      const clickLabel = opts.button === 'right'
        ? L('右键点击', 'Right click')
        : (opts.clickCount === 2 ? L('双击元素', 'Double click') : L('点击元素', 'Clicking'));
      if (await cursor(tabId, { action: 'move', x: box.x, y: box.y, rect: boxRect(box), label: clickLabel })) {
        await sleep(160);
      }
      await cursor(tabId, { action: clickAction, x: box.x, y: box.y, rect: boxRect(box), label: clickLabel });
    }
    await send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y, button: 'none', buttons: 0 });
    await sleep(20);
    await send(tabId, 'Input.dispatchMouseEvent', {
      type: 'mousePressed', x: box.x, y: box.y, button: opts.button === 'right' ? 'right' : 'left',
      buttons: opts.button === 'right' ? 2 : 1, clickCount: opts.clickCount === 2 ? 2 : 1
    });
    await sleep(30);
    await send(tabId, 'Input.dispatchMouseEvent', {
      type: 'mouseReleased', x: box.x, y: box.y, button: opts.button === 'right' ? 'right' : 'left',
      buttons: 0, clickCount: opts.clickCount === 2 ? 2 : 1
    });
    if (opts.waitForNavigation !== false) await sleep(Number(opts.settleMs) || 350);
    return { ok: true, clicked: box.selector, tag: box.tag, text: box.text, x: Math.round(box.x), y: Math.round(box.y) };
  }

  const MODIFIERS = { alt: 1, ctrl: 2, control: 2, meta: 4, cmd: 4, command: 4, shift: 8 };

  const KEY_CODES = {
    Enter: { code: 'Enter', keyCode: 13, text: '\r' },
    Tab: { code: 'Tab', keyCode: 9 },
    Escape: { code: 'Escape', keyCode: 27 },
    Backspace: { code: 'Backspace', keyCode: 8 },
    Delete: { code: 'Delete', keyCode: 46 },
    ArrowUp: { code: 'ArrowUp', keyCode: 38 },
    ArrowDown: { code: 'ArrowDown', keyCode: 40 },
    ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
    ArrowRight: { code: 'ArrowRight', keyCode: 39 },
    Space: { code: 'Space', keyCode: 32, text: ' ', key: ' ' },
    Home: { code: 'Home', keyCode: 36 },
    End: { code: 'End', keyCode: 35 },
    PageUp: { code: 'PageUp', keyCode: 33 },
    PageDown: { code: 'PageDown', keyCode: 34 },
    Insert: { code: 'Insert', keyCode: 45 }
  };

  const KEY_ALIASES = {
    Esc: 'Escape', Return: 'Enter', Del: 'Delete', Up: 'ArrowUp', Down: 'ArrowDown',
    Left: 'ArrowLeft', Right: 'ArrowRight', ' ': 'Space', Spacebar: 'Space', Ins: 'Insert'
  };

  const PUNCT_CODES = {
    '-': ['Minus', 189], '_': ['Minus', 189], '=': ['Equal', 187], '+': ['Equal', 187],
    '[': ['BracketLeft', 219], '{': ['BracketLeft', 219], ']': ['BracketRight', 221], '}': ['BracketRight', 221],
    '\\': ['Backslash', 220], '|': ['Backslash', 220], ';': ['Semicolon', 186], ':': ['Semicolon', 186],
    "'": ['Quote', 222], '"': ['Quote', 222], ',': ['Comma', 188], '<': ['Comma', 188],
    '.': ['Period', 190], '>': ['Period', 190], '/': ['Slash', 191], '?': ['Slash', 191],
    '`': ['Backquote', 192], '~': ['Backquote', 192]
  };

  const SHIFTED_DIGITS = { '!': 1, '@': 2, '#': 3, '$': 4, '%': 5, '^': 6, '&': 7, '*': 8, '(': 9, ')': 0 };

  function canonicalKey(raw) {
    if (raw.length === 1) return KEY_ALIASES[raw] || raw;
    const lower = raw.toLowerCase();
    for (const name of Object.keys(KEY_CODES)) if (name.toLowerCase() === lower) return name;
    for (const alias of Object.keys(KEY_ALIASES)) if (alias.toLowerCase() === lower) return KEY_ALIASES[alias];
    return raw;
  }

  function keySpec(rawKey) {
    const name = canonicalKey(String(rawKey));
    if (KEY_CODES[name]) {
      const spec = KEY_CODES[name];
      return { key: spec.key || name, code: spec.code, keyCode: spec.keyCode, text: spec.text || '', printable: false };
    }
    const fn = /^f([1-9]|1[0-2])$/i.exec(name);
    if (fn) {
      const index = Number(fn[1]);
      return { key: 'F' + index, code: 'F' + index, keyCode: 111 + index, text: '', printable: false };
    }
    if (name.length === 1) {
      if (/[a-z]/i.test(name)) return { key: name, code: 'Key' + name.toUpperCase(), keyCode: name.toUpperCase().charCodeAt(0), text: name, printable: true };
      if (/[0-9]/.test(name)) return { key: name, code: 'Digit' + name, keyCode: 48 + Number(name), text: name, printable: true };
      if (SHIFTED_DIGITS[name] !== undefined) {
        const digit = SHIFTED_DIGITS[name];
        return { key: name, code: 'Digit' + digit, keyCode: 48 + digit, text: name, printable: true };
      }
      if (PUNCT_CODES[name]) return { key: name, code: PUNCT_CODES[name][0], keyCode: PUNCT_CODES[name][1], text: name, printable: true };
      return { key: name, code: '', keyCode: 0, text: name, printable: true };
    }
    return { key: name, code: name, keyCode: 0, text: '', printable: false };
  }

  async function pressKey(tabId, key, modifiers) {
    const spec = keySpec(key);
    const mask = (modifiers || []).reduce((sum, name) => sum | (MODIFIERS[String(name).toLowerCase()] || 0), 0);
    // With Ctrl/Alt/Meta held, a key is a shortcut, not text input: never emit a char event.
    const shortcut = (mask & (1 | 2 | 4)) !== 0;
    const base = {
      key: spec.key,
      code: spec.code,
      windowsVirtualKeyCode: spec.keyCode,
      nativeVirtualKeyCode: spec.keyCode,
      modifiers: mask
    };
    await send(tabId, 'Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base, ...(spec.text && !spec.printable && !shortcut ? { text: spec.text } : {}) });
    if (spec.text && !shortcut) {
      await send(tabId, 'Input.dispatchKeyEvent', { type: 'char', ...base, text: spec.text });
    }
    await send(tabId, 'Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  }

  const CLEAR_SOURCE = `
        var el = hit.el; var doc = el.ownerDocument; var win = doc.defaultView || window;
        var tag = el.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
          var ctor = tag === 'INPUT' ? win.HTMLInputElement : (tag === 'TEXTAREA' ? win.HTMLTextAreaElement : win.HTMLSelectElement);
          var desc = ctor ? Object.getOwnPropertyDescriptor(ctor.prototype, 'value') : null;
          if (desc && desc.set) desc.set.call(el, ''); else el.value = '';
          el.dispatchEvent(new win.Event('input', { bubbles: true }));
          el.dispatchEvent(new win.Event('change', { bubbles: true }));
          return true;
        }
        if (el.isContentEditable) {
          try { el.focus(); } catch (e) { }
          var removed = false;
          try {
            var range = doc.createRange();
            range.selectNodeContents(el);
            var sel = win.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            removed = doc.execCommand('delete', false);
          } catch (e) { removed = false; }
          if (!removed) {
            el.textContent = '';
            el.dispatchEvent(new win.Event('input', { bubbles: true }));
          }
          return true;
        }
        return false;`;

  async function type(tabId, params) {
    await guardPage(tabId);
    const target = params.selector || params.ref;
    if (!target) throw new Error(L('必须给 selector 或 ref', 'A selector or ref is required'));
    const box = await locate(tabId, target);
    if (box.disabled) throw new Error(L('元素处于 disabled 状态', 'Element is disabled'));
    const typeLabel = L('正在输入内容', 'Typing');
    if (await cursor(tabId, { action: 'move', x: box.x, y: box.y, rect: boxRect(box), label: typeLabel })) {
      await sleep(150);
    }
    await cursor(tabId, { action: 'click', x: box.x, y: box.y, rect: boxRect(box), label: typeLabel });
    await click(tabId, target, { waitForNavigation: false, settleMs: 60, _cursor: false });
    if (params.clear === true) {
      await evaluate(tabId, `(function(){
        var hit = ${box.finder};
        if (!hit || !hit.el) return false;
        ${CLEAR_SOURCE}
      })()`, { timeout: 5000 });
    }
    const text = String(params.text === undefined || params.text === null ? '' : params.text);
    if (text) {
      await send(tabId, 'Input.insertText', { text });
    }
    if (params.submit === true) await pressKey(tabId, 'Enter', []);
    await sleep(params.settleMs === undefined ? 150 : Number(params.settleMs));
    const value = await evaluate(tabId, `(function(){
      var hit = ${box.finder};
      if (!hit || !hit.el) return null;
      var el = hit.el;
      if (typeof el.value === 'string') return el.value.slice(0, 200);
      if (el.isContentEditable) return String(el.innerText || el.textContent || '').slice(0, 200);
      return null;
    })()`, { timeout: 5000 }).catch(() => null);
    return { ok: true, target: box.selector, typed: clip(text, 200), value };
  }

  async function key(tabId, params) {
    await guardPage(tabId);
    const value = String(params.key || '').trim();
    if (!value) throw new Error('key 不能为空');
    const parts = value.split('+').map(item => item.trim()).filter(Boolean);
    const combo = parts.length > 1;
    const main = combo ? parts[parts.length - 1] : value;
    const modifiers = combo ? parts.slice(0, -1) : [];
    if (params.ref || params.selector) {
      const target = params.ref || params.selector;
      await click(tabId, target, { waitForNavigation: false, settleMs: 50 });
    } else {
      await cursor(tabId, { action: 'label', label: L(`按键 ${clip(value, 18)}`, `Key ${clip(value, 18)}`) });
    }
    await pressKey(tabId, main, modifiers);
    await sleep(Number(params.settleMs) || 120);
    return { ok: true, key: value, target: params.ref || params.selector || '(当前焦点)' };
  }

  async function hover(tabId, target) {
    await guardPage(tabId);
    const box = await locate(tabId, target);
    if (await cursor(tabId, { action: 'move', x: box.x, y: box.y, rect: boxRect(box), label: L('悬停元素', 'Hovering') })) {
      await sleep(140);
    }
    await send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y, button: 'none', buttons: 0 });
    await sleep(200);
    return { ok: true, hovered: box.selector, tag: box.tag };
  }

  async function scroll(tabId, params) {
    await guardPage(tabId);
    if (params.selector || params.ref) {
      const box = await locate(tabId, params.ref || params.selector);
      await cursor(tabId, { action: 'scroll', x: box.x, y: box.y, rect: boxRect(box), label: L('滚动到元素', 'Scrolling to element') });
      return { ok: true, scrolledTo: box.selector };
    }
    await cursor(tabId, { action: 'scroll', label: L('正在滚动页面', 'Scrolling') });
    if (params.to === 'top' || params.to === 'bottom') {
      const result = await evaluate(tabId, `(function(){
        var top = ${params.to === 'top' ? '0' : 'document.documentElement.scrollHeight'};
        window.scrollTo(0, top);
        return { y: Math.round(window.scrollY), height: document.documentElement.scrollHeight };
      })()`);
      return { ok: true, ...result };
    }
    if (Number.isFinite(Number(params.x)) && Number.isFinite(Number(params.y))) {
      const result = await evaluate(tabId, `(function(){ window.scrollTo(${Number(params.x)}, ${Number(params.y)}); return { y: Math.round(window.scrollY) }; })()`);
      return { ok: true, ...result };
    }
    const delta = Number(params.deltaY) || 600;
    await send(tabId, 'Input.dispatchMouseEvent', {
      type: 'mouseWheel', x: 200, y: 300, deltaX: Number(params.deltaX) || 0, deltaY: delta, button: 'none', buttons: 0
    });
    await sleep(220);
    const y = await evaluate(tabId, 'Math.round(window.scrollY)').catch(() => null);
    return { ok: true, deltaY: delta, scrollY: y };
  }

  async function selectOption(tabId, params) {
    await guardPage(tabId);
    if (!params.selector && !params.ref) throw new Error(L('必须给 selector 或 ref', 'A selector or ref is required'));
    const selector = params.ref || params.selector;
    const box = await locate(tabId, selector);
    if (await cursor(tabId, { action: 'move', x: box.x, y: box.y, rect: boxRect(box), label: L('选择选项', 'Selecting option') })) {
      await sleep(130);
    }
    const wanted = String(params.value === undefined ? '' : params.value);
    const result = await evaluate(tabId, `(function(){
      var hit = ${box.finder};
      var el = hit && hit.el;
      if (!el || el.tagName !== 'SELECT') return { error: 'not a <select> element' };
      var win = el.ownerDocument.defaultView || window;
      var options = Array.prototype.slice.call(el.options).map(function(o){ return { value: o.value, text: (o.textContent||'').trim() }; });
      var hit2 = null;
      for (var i = 0; i < options.length; i++) {
        if (options[i].value === ${JSON.stringify(wanted)} || options[i].text === ${JSON.stringify(wanted)}) { hit2 = options[i].value; break; }
      }
      if (hit2 === null) return { error: 'no matching option', options: options.slice(0, 40) };
      var setter = Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, 'value');
      if (setter && setter.set) setter.set.call(el, hit2); else el.value = hit2;
      el.dispatchEvent(new win.Event('input', { bubbles: true }));
      el.dispatchEvent(new win.Event('change', { bubbles: true }));
      return { selected: hit2, options: options.length };
    })()`, { timeout: 5000 });
    if (result && result.error) return { error: result.error, options: result.options };
    return { ok: true, target: box.selector, ...result };
  }

  async function upload(tabId, params) {
    await guardPage(tabId);
    const files = Array.isArray(params.files) ? params.files.map(String).filter(Boolean) : [];
    if (!files.length) throw new Error(L('files 不能为空', 'files must not be empty'));
    const selector = params.ref || params.selector;
    if (!selector) throw new Error(L('必须给 selector 或 ref', 'A selector or ref is required'));
    const box = await locate(tabId, selector);
    if (box.tag !== 'input' || box.inputType !== 'file') {
      throw new Error(L('目标不是文件输入框：', 'Target is not a file input: ') + box.selector);
    }
    const handle = await send(tabId, 'Runtime.evaluate', {
      expression: `(function(){ var hit = ${box.finder}; return hit && hit.el ? hit.el : null; })()`,
      returnByValue: false
    });
    const objectId = handle && handle.result && handle.result.objectId;
    if (!objectId) throw new Error(L('无法定位文件输入框', 'Cannot locate the file input'));
    try {
      await send(tabId, 'DOM.setFileInputFiles', { objectId, files });
    } finally {
      send(tabId, 'Runtime.releaseObject', { objectId }).catch(() => { });
    }
    await sleep(200);
    return { ok: true, target: box.selector, files };
  }

  async function handleDialog(tabId, params) {
    const state = await attach(Number(tabId));
    if (params && (params.policy === 'accept' || params.policy === 'dismiss')) {
      state.dialogPolicy = { accept: params.policy === 'accept', promptText: String(params.promptText || '') };
    }
    if (params && params.resolve === true) {
      try {
        await chrome.debugger.sendCommand({ tabId: Number(tabId) }, 'Page.handleJavaScriptDialog', {
          accept: params.accept !== false,
          promptText: String(params.promptText || '')
        });
      } catch (error) {
        return { ok: false, note: '当前没有待处理的对话框', error: error.message };
      }
    }
    return {
      ok: true,
      policy: state.dialogPolicy,
      opened: state.dialogs.slice(-10),
      note: '智能体运行期间按策略自动处理弹窗（默认接受并记录）；运行结束后弹窗交还给用户。要改成自动取消，把 policy 设为 dismiss。'
    };
  }

  async function waitFor(tabId, params) {
    await guardPage(tabId);
    const timeout = Math.max(200, Math.min(30000, Number(params.timeoutMs) || 8000));
    const started = now();
    if (params.selector || params.text) {
      const selector = params.selector ? String(params.selector) : '';
      const text = params.text ? String(params.text) : '';
      const wantHidden = params.state === 'hidden';
      const expression = `(function(){
        var found = null;
        ${selector ? `try { found = document.querySelector(${JSON.stringify(selector)}); } catch (e) { return { error: e.message }; }` : `var nodes = Array.prototype.slice.call(document.querySelectorAll('body *')).slice(0, 4000);
        for (var i = 0; i < nodes.length; i++) { var t = nodes[i].textContent || ''; if (t.indexOf(${JSON.stringify(text)}) !== -1) { found = nodes[i]; break; } }`}
        if (!found) return { visible: false };
        var rect = found.getBoundingClientRect();
        var style = null;
        try { style = getComputedStyle(found); } catch (e) { }
        var visible = rect.width > 0 && rect.height > 0 && (!style || (style.visibility !== 'hidden' && style.display !== 'none'));
        return { visible: visible };
      })()`;
      while (now() - started < timeout) {
        const result = await evaluate(tabId, expression, { timeout: 5000 }).catch(() => null);
        if (result && result.error) return { error: '选择器语法错误：' + result.error };
        const matched = result ? result.visible === true : false;
        if (wantHidden ? !matched : matched) {
          return { ok: true, waitedMs: now() - started, state: wantHidden ? 'hidden' : 'visible', target: selector || text };
        }
        await sleep(140);
      }
      return { ok: false, timedOut: true, waitedMs: now() - started, target: selector || text, note: '等待超时，目标没有变成期望状态' };
    }
    if (params.networkIdle === true) {
      const state = await attach(Number(tabId));
      const idle = Math.max(200, Number(params.idleMs) || 600);
      while (now() - started < timeout) {
        if (now() - (state.netLastAt || 0) >= idle) {
          return { ok: true, waitedMs: now() - started, state: 'network-idle' };
        }
        await sleep(120);
      }
      return { ok: false, timedOut: true, waitedMs: now() - started, note: '网络一直没安静下来' };
    }
    const ms = Math.max(0, Math.min(30000, Number(params.ms) || 800));
    await sleep(ms);
    return { ok: true, waitedMs: ms };
  }

  async function networkList(tabId, params) {
    const state = await attach(Number(tabId));
    const limit = Math.max(1, Math.min(NET_MAX, Number(params.limit) || 40));
    const keyword = String(params.keyword || '').toLowerCase();
    const withBody = params.includeBody === true;
    const ids = state.netOrder.slice(-Math.min(limit * 3, NET_MAX)).reverse();
    const items = [];
    for (const id of ids) {
      if (items.length >= limit) break;
      const record = state.net.get(id);
      if (!record) continue;
      if (keyword && !(record.url.toLowerCase().includes(keyword) || record.method.toLowerCase().includes(keyword))) continue;
      const item = {
        id: record.id,
        method: record.method,
        url: record.url,
        status: record.status || (record.failed ? 0 : 'pending'),
        type: record.type,
        mime: record.mime || undefined,
        ms: record.ms || undefined,
        bytes: record.size || undefined,
        failed: record.failed || undefined,
        postData: record.postData || undefined
      };
      if (withBody && record.status) {
        try {
          const body = await send(tabId, 'Network.getResponseBody', { requestId: record.id });
          item.body = clip(body && body.body || '', 2000);
          item.base64 = body && body.base64Encoded === true ? true : undefined;
        } catch (error) {
          item.bodyError = clip(error.message, 120);
        }
      }
      items.push(item);
    }
    return {
      tabId: Number(tabId),
      captured: state.netOrder.length,
      since: state.attachedAt || 0,
      items,
      hint: items.length
        ? '用 id 配 includeBody 拉响应体；或者 keyword 过滤。'
        : '缓冲从附加调试器那一刻开始记，页面加载初期的请求抓不到。要抓初始化请求：先 browser_navigate 刷新（或 reload），再回来读。'
    };
  }

  async function consoleLogs(tabId, params) {
    const state = await attach(Number(tabId));
    const limit = Math.max(1, Math.min(LOG_MAX, Number(params.limit) || 40));
    const level = String(params.level || '').toLowerCase();
    let items = state.logs.slice(-limit * 3);
    if (level && level !== 'all') items = items.filter(item => String(item.level).toLowerCase() === level);
    items = items.slice(-limit);
    return {
      count: items.length,
      total: state.logs.length,
      items: items.map(item => ({
        level: item.level,
        text: clip(item.text, 800),
        url: item.url || undefined,
        line: item.line,
        exception: item.exception || undefined
      })),
      hint: items.length ? '' : '缓冲里还没有输出，先刷新页面或触发一下交互。'
    };
  }

  async function screenshot(tabId, params) {
    await guardPage(tabId);
    const fullPage = params.fullPage === true;
    let request = { format: 'png', fromSurface: true };
    let width = 0;
    let height = 0;
    let truncated = false;
    if (fullPage) {
      const layout = await send(tabId, 'Page.getLayoutMetrics');
      const size = (layout && (layout.cssContentSize || layout.contentSize)) || {};
      width = Math.max(1, Math.ceil(Number(size.width) || 0));
      const fullHeight = Math.max(1, Math.ceil(Number(size.height) || 0));
      height = Math.min(FULL_PAGE_MAX_HEIGHT, fullHeight);
      truncated = fullHeight > height;
      request = {
        format: 'jpeg',
        quality: 80,
        fromSurface: true,
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height, scale: 1 }
      };
    }
    const numTabId = Number(tabId);
    const savedLabel = lastCursorLabel.get(numTabId) || '';
    await cursor(tabId, { action: 'hide', immediate: true, keepState: true });
    let result;
    try {
      result = await send(tabId, 'Page.captureScreenshot', request);
    } finally {
      if (tabInUse(numTabId)) {
        cursor(tabId, { action: 'label', label: savedLabel || L('正在查看页面', 'Inspecting page') }).catch(() => { });
      }
    }
    const data = (result && result.data) || '';
    if (!data) throw new Error(L('截图失败，页面可能还未渲染', 'Screenshot failed; the page may not have rendered yet'));
    if (!fullPage) {
      const metrics = await evaluate(tabId, '(function(){ return { w: window.innerWidth, h: window.innerHeight }; })()', { timeout: 5000 }).catch(() => ({}));
      width = (metrics && metrics.w) || 0;
      height = (metrics && metrics.h) || 0;
    }
    const mime = request.format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const id = 'shot_' + now().toString(36) + Math.random().toString(36).slice(2, 6);
    const entry = {
      id,
      tabId: Number(tabId),
      at: now(),
      url: clip(await tabUrl(tabId), 300),
      fullPage,
      width,
      height,
      bytes: Math.round(data.length * 0.75),
      dataUrl: `data:${mime};base64,` + data
    };
    try {
      const store = await chrome.storage.session.get(SHOT_KEY);
      let list = Array.isArray(store[SHOT_KEY]) ? store[SHOT_KEY] : [];
      // Keep at most one full-page shot: they are large and session storage quota is small.
      if (fullPage) list = list.filter(item => !item.fullPage);
      list.push(entry);
      while (list.length > SHOT_MAX) list.shift();
      await chrome.storage.session.set({ [SHOT_KEY]: list });
    } catch (error) {
      try { await chrome.storage.session.set({ [SHOT_KEY]: [entry] }); } catch (_) {
        try { await chrome.storage.session.remove(SHOT_KEY); } catch (__) { }
      }
    }
    chrome.runtime.sendMessage({ type: 'CORTEXA_SHOT', shot: { id, dataUrl: entry.dataUrl, url: entry.url, width: entry.width, height: entry.height } }).catch(() => { });
    return {
      ok: true,
      shotId: id,
      width: entry.width,
      height: entry.height,
      truncated: truncated || undefined,
      kb: Math.round(entry.bytes / 1024),
      note: '截图已推到侧边栏对话里，用户能直接看到；你这边不需要再读图片内容。'
    };
  }

  async function go(tabId, params) {
    const target = String(params.url || '').trim();
    const action = String(params.action || (target ? 'goto' : 'reload'));
    if (action === 'back' || action === 'forward') {
      const history = await send(tabId, 'Page.getNavigationHistory');
      const index = Number(history.currentIndex) + (action === 'back' ? -1 : 1);
      const entry = (history.entries || [])[index];
      if (!entry) throw new Error(action === 'back' ? '已经到最前面了' : '已经没有下一页了');
      await send(tabId, 'Page.navigateToHistoryEntry', { entryId: entry.id });
      await sleep(400);
      return { ok: true, action, url: entry.url };
    }
    if (action === 'reload') {
      await send(tabId, 'Page.reload', { ignoreCache: params.hard === true });
      await sleep(400);
      return { ok: true, action: 'reload', hard: params.hard === true };
    }
    if (!target) throw new Error(L('url 不能为空', 'url must not be empty'));
    const url = /^[a-z]+:\/\//i.test(target) ? target : (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(target) ? 'https://' + target : target);
    let protocol = '';
    try { protocol = new URL(url).protocol; } catch (_) { protocol = ''; }
    if (protocol !== 'http:' && protocol !== 'https:') {
      throw new Error(L('只允许打开 http(s) 地址，已拒绝：', 'Only http(s) URLs are allowed; rejected: ') + clip(target, 80));
    }
    const result = await send(tabId, 'Page.navigate', { url });
    await sleep(Number(params.settleMs) || 500);
    return { ok: true, action: 'goto', url, frameId: result && result.frameId, errorText: result && result.errorText };
  }

  async function tabs(tabId, params) {
    const action = String(params.action || 'list');
    if (action === 'list') {
      const list = await chrome.tabs.query({});
      const current = Number(tabId);
      return {
        count: list.length,
        items: list.map(tab => ({
          tabId: tab.id,
          active: tab.active,
          windowId: tab.windowId,
          title: clip(tab.title || '', 80),
          url: clip(tab.url || '', 200),
          status: tab.status,
          debug: sessions.has(tab.id) && sessions.get(tab.id).attached
        })),
        current: Number.isFinite(current) ? current : undefined
      };
    }
    if (action === 'activate') {
      const id = Number(params.targetTabId || params.tabId2 || 0);
      if (!id) throw new Error('activate 需要 targetTabId');
      const tab = await chrome.tabs.update(id, { active: true });
      if (tab && tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => { });
      return { ok: true, activated: id, url: clip((tab && tab.url) || '', 200) };
    }
    if (action === 'open') {
      const url = String(params.url || 'about:blank');
      if (url !== 'about:blank' && !/^https?:\/\//i.test(url)) {
        throw new Error(L('只允许打开 http(s) 地址，已拒绝：', 'Only http(s) URLs are allowed; rejected: ') + clip(url, 80));
      }
      const tab = await chrome.tabs.create({ url, active: params.active !== false });
      return { ok: true, tabId: tab.id, url: clip(tab.url || url, 200) };
    }
    if (action === 'close') {
      const id = Number(params.targetTabId || 0);
      if (!id) throw new Error('close 需要 targetTabId');
      await chrome.tabs.remove(id);
      return { ok: true, closed: id };
    }
    if (action === 'detach') {
      const id = Number(params.targetTabId || tabId);
      return await detach(id);
    }
    throw new Error('不支持的 action：' + action);
  }

  async function emulation(tabId, params) {
    await guardPage(tabId);
    const action = String(params.action || '');
    if (action === 'viewport') {
      await send(tabId, 'Emulation.setDeviceMetricsOverride', {
        width: Math.max(200, Number(params.width) || 390),
        height: Math.max(200, Number(params.height) || 844),
        deviceScaleFactor: Number(params.deviceScaleFactor) || 1,
        mobile: params.mobile === true
      });
      const measured = await evaluate(tabId, '(function(){ return { innerWidth: window.innerWidth, clientWidth: document.documentElement.clientWidth, dpr: window.devicePixelRatio, hasViewportMeta: !!document.querySelector(\'meta[name="viewport"]\') }; })()', { timeout: 5000 }).catch(() => ({}));
      return {
        ok: true,
        viewport: { width: params.width, height: params.height, mobile: params.mobile === true },
        measured,
        note: params.mobile === true && measured && measured.innerWidth !== Number(params.width)
          ? 'mobile=true 且页面没有 viewport meta 时，布局视口会按 980 算，这是浏览器自己的行为，不是没生效。'
          : undefined
      };
    }
    if (action === 'ua') {
      const ua = String(params.userAgent || '');
      if (!ua) throw new Error('ua 需要 userAgent');
      await send(tabId, 'Emulation.setUserAgentOverride', { userAgent: ua });
      return { ok: true, userAgent: ua };
    }
    if (action === 'geo') {
      await send(tabId, 'Emulation.setGeolocationOverride', {
        latitude: Number(params.latitude) || 0,
        longitude: Number(params.longitude) || 0,
        accuracy: Number(params.accuracy) || 10
      });
      return { ok: true, geo: { latitude: params.latitude, longitude: params.longitude } };
    }
    if (action === 'timezone') {
      await send(tabId, 'Emulation.setTimezoneOverride', { timezoneId: String(params.timezoneId || 'Asia/Shanghai') });
      return { ok: true, timezoneId: params.timezoneId || 'Asia/Shanghai' };
    }
    if (action === 'network') {
      await send(tabId, 'Network.emulateNetworkConditions', {
        offline: params.offline === true,
        latency: Math.max(0, Number(params.latency) || 0),
        downloadThroughput: Math.max(-1, Number(params.downloadKbps) ? Number(params.downloadKbps) * 1024 / 8 : -1),
        uploadThroughput: Math.max(-1, Number(params.uploadKbps) ? Number(params.uploadKbps) * 1024 / 8 : -1)
      });
      return { ok: true, network: { offline: params.offline === true, latency: params.latency || 0 } };
    }
    if (action === 'reset') {
      await send(tabId, 'Emulation.clearDeviceMetricsOverride').catch(() => { });
      await send(tabId, 'Emulation.setUserAgentOverride', { userAgent: '' }).catch(() => { });
      await send(tabId, 'Emulation.clearGeolocationOverride').catch(() => { });
      await send(tabId, 'Emulation.setTimezoneOverride', { timezoneId: '' }).catch(() => { });
      await send(tabId, 'Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }).catch(() => { });
      return { ok: true, reset: true };
    }
    throw new Error('不支持的 action：' + action);
  }

  async function detach(tabId) {
    const id = Number(tabId);
    const state = sessions.get(id);
    if (state && state.idleTimer) {
      clearTimeout(state.idleTimer);
      state.idleTimer = null;
    }
    cursor(id, { action: 'hide', immediate: true }).catch(() => { });
    try {
      await chrome.debugger.detach({ tabId: id });
    } catch (error) {
      sessions.delete(id);
      return { ok: true, detached: id, note: '本来就没挂着：' + clip(error.message, 80) };
    }
    sessions.delete(id);
    return { ok: true, detached: id, wasExternal: !!(state && state.external) };
  }

  async function releaseAll() {
    const ids = Array.from(sessions.keys());
    for (const id of ids) {
      try { await chrome.debugger.detach({ tabId: id }); } catch (_) { }
      sessions.delete(id);
    }
    try { await chrome.storage.session.remove(SHOT_KEY); } catch (_) { }
    return ids.length;
  }

  self.CORTEXA_BROWSER = {
    attach,
    detach,
    releaseAll,
    beginRun,
    endRun,
    cursor,
    send,
    evaluate,
    snapshot,
    click,
    type,
    key,
    hover,
    scroll,
    select: selectOption,
    upload,
    dialog: handleDialog,
    waitFor,
    network: networkList,
    console: consoleLogs,
    screenshot,
    go,
    tabs,
    emulation
  };
})();
