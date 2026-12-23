(function () {
  'use strict';
  if (self.CORTEXA_PAGEFN) return;

  function domQuery(sel, max, attrs) {
    let nodes;
    try { nodes = Array.from(document.querySelectorAll(sel)); } catch (error) { return { error: '选择器无效：' + error.message }; }
    nodes = nodes.filter(node => !(node.closest && node.closest('[data-cortexa-ignore]')));
    return {
      count: nodes.length,
      items: nodes.slice(0, max).map(node => {
        const item = {
          tag: node.tagName.toLowerCase(),
          text: (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 240)
        };
        if (attrs.length) item.attrs = Object.fromEntries(attrs.map(name => [name, node.getAttribute(name)]));
        return item;
      })
    };
  }

  function pageText(limit) {
    const clone = document.body ? document.body.cloneNode(true) : null;
    if (!clone) return { title: document.title, text: '' };
    clone.querySelectorAll('script,style,noscript,template,svg,[data-cortexa-ignore]').forEach(node => node.remove());
    const raw = (clone.innerText || clone.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
    return { title: document.title, url: location.href, total: raw.length, text: raw.slice(0, limit) };
  }

  function pageStorage(target, withValue, max) {
    const store = target === 'session' ? sessionStorage : localStorage;
    const items = [];
    try {
      for (let i = 0; i < store.length && items.length < max; i++) {
        const key = store.key(i);
        const value = store.getItem(key) || '';
        items.push(withValue
          ? { key, length: value.length, value: value.slice(0, 200) }
          : { key, length: value.length });
      }
    } catch (error) { return { error: error.message }; }
    return { type: target, count: store.length, items };
  }

  function collectEndpoints() {
    const scripts = Array.from(document.scripts).map(node => node.src).filter(Boolean);
    const links = Array.from(document.querySelectorAll('link[href]')).map(node => node.getAttribute('href')).filter(Boolean);
    const html = document.documentElement ? document.documentElement.innerHTML : '';
    const found = new Set();
    const regex = /["'`](\/[A-Za-z0-9_\-./?=&%{}:]{3,140})["'`]/g;
    let match;
    while ((match = regex.exec(html)) && found.size < 400) {
      const path = match[1];
      if (/\.(png|jpe?g|gif|svg|webp|ico|css|woff2?|ttf|map)$/i.test(path)) continue;
      if (path.startsWith('//')) continue;
      found.add(path);
    }
    return {
      scripts: [...new Set(scripts)].slice(0, 80),
      styles: [...new Set(links)].slice(0, 40),
      paths: [...found].slice(0, 150),
      forms: Array.from(document.forms).map(form => ({ action: form.getAttribute('action'), method: form.method })),
      inlineScriptHandlers: Array.from(document.querySelectorAll('[onclick],[onsubmit]')).length
    };
  }

  function cursorControl(payload) {
    const data = payload && typeof payload === 'object' ? payload : {};
    const HOST_ID = '__cortexa_cursor_host__';
    const STATE_KEY = '__CORTEXA_CURSOR_STATE__';
    const action = String(data.action || 'move');

    const teardown = (immediate) => {
      const st = window[STATE_KEY];
      if (st) {
        if (st.idleTimer) clearTimeout(st.idleTimer);
        if (st.hideTimer) clearTimeout(st.hideTimer);
        if (st.pressTimer) clearTimeout(st.pressTimer);
        if (st.rectTimer) clearTimeout(st.rectTimer);
      }
      const host = document.getElementById(HOST_ID);
      if (!host) {
        window[STATE_KEY] = null;
        return;
      }
      if (immediate || !st || !st.wrap) {
        host.remove();
        window[STATE_KEY] = null;
        return;
      }
      st.wrap.style.opacity = '0';
      if (st.box) st.box.style.opacity = '0';
      st.hideTimer = setTimeout(() => {
        const cur = document.getElementById(HOST_ID);
        if (cur) cur.remove();
        window[STATE_KEY] = null;
      }, 220);
    };

    if (action === 'hide') {
      teardown(data.immediate === true);
      return { ok: true };
    }

    const rootParent = document.documentElement || document.body;
    if (!rootParent) return { ok: false };

    let st = window[STATE_KEY];
    let host = document.getElementById(HOST_ID);
    if (!host || !st || !st.wrap) {
      if (host) host.remove();
      host = document.createElement('div');
      host.id = HOST_ID;
      host.setAttribute('data-cortexa-ignore', '1');
      host.style.cssText = 'position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;overflow:hidden!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;';
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = [
        ':host{all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647;}',
        '.cx-box{position:fixed;left:0;top:0;width:0;height:0;border-radius:6px;border:1.5px solid rgba(79,91,213,0.92);background:rgba(79,91,213,0.09);box-shadow:0 0 0 3px rgba(79,91,213,0.12);opacity:0;pointer-events:none;transition:transform 0.2s cubic-bezier(0.22,1,0.36,1),width 0.2s cubic-bezier(0.22,1,0.36,1),height 0.2s cubic-bezier(0.22,1,0.36,1),opacity 0.2s ease;}',
        '.cx-wrap{position:fixed;left:0;top:0;pointer-events:none;will-change:transform,opacity;opacity:0;transition:transform 0.28s cubic-bezier(0.22,1,0.36,1),opacity 0.18s ease;}',
        '.cx-ptr{position:relative;width:24px;height:24px;margin:-2px 0 0 -3px;transform-origin:3px 2px;transition:transform 0.1s ease;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.42)) drop-shadow(0 0.5px 1px rgba(0,0,0,0.28));}',
        '.cx-wrap.is-down .cx-ptr{transform:scale(0.84);}',
        '.cx-tag{position:absolute;left:16px;top:16px;display:inline-flex;align-items:center;gap:6px;padding:3px 9px 3px 7px;border-radius:999px;background:rgba(18,18,22,0.88);border:1px solid rgba(255,255,255,0.16);color:#f8f9fb;font:500 11px/1.35 -apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC","Segoe UI",sans-serif;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,0.24);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);opacity:0;transform:translateY(-2px);transition:opacity 0.16s ease,transform 0.16s ease,left 0.15s ease,top 0.15s ease;}',
        '.cx-tag.show{opacity:1;transform:translateY(0);}',
        '.cx-tag.flip-x{left:auto;right:12px;}',
        '.cx-tag.flip-y{top:auto;bottom:14px;}',
        '.cx-dot{width:6px;height:6px;border-radius:999px;background:#60a5fa;box-shadow:0 0 8px rgba(96,165,250,0.9);flex-shrink:0;animation:cx-pulse 1.2s ease-in-out infinite;}',
        '.cx-ripple{position:fixed;left:0;top:0;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:999px;border:2px solid rgba(59,130,246,0.95);background:rgba(59,130,246,0.18);pointer-events:none;animation:cx-rip 0.46s cubic-bezier(0.16,1,0.3,1) forwards;}',
        '.cx-ripple.right{border-color:rgba(139,92,246,0.95);background:rgba(139,92,246,0.18);}',
        '@keyframes cx-rip{0%{transform:translate3d(var(--rx),var(--ry),0) scale(0.25);opacity:0.95;}100%{transform:translate3d(var(--rx),var(--ry),0) scale(1.75);opacity:0;}}',
        '@keyframes cx-pulse{0%,100%{opacity:1;transform:scale(1);}50%{opacity:0.45;transform:scale(0.75);}}'
      ].join('');
      const box = document.createElement('div');
      box.className = 'cx-box';
      const wrap = document.createElement('div');
      wrap.className = 'cx-wrap';
      const ptr = document.createElement('div');
      ptr.className = 'cx-ptr';
      ptr.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 2.2L3 18.8L7.4 14.6L10.3 20.6C10.6 21.2 11.3 21.4 11.9 21.1C12.5 20.8 12.7 20.1 12.4 19.5L9.6 13.6L15.4 13.6L3 2.2Z" fill="#0B0B0D" stroke="#FFFFFF" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"/></svg>';
      const tag = document.createElement('div');
      tag.className = 'cx-tag';
      const dot = document.createElement('span');
      dot.className = 'cx-dot';
      const txt = document.createElement('span');
      tag.appendChild(dot);
      tag.appendChild(txt);
      wrap.appendChild(ptr);
      wrap.appendChild(tag);
      shadow.appendChild(style);
      shadow.appendChild(box);
      shadow.appendChild(wrap);
      rootParent.appendChild(host);

      const startX = Math.max(40, Math.min(window.innerWidth - 60, Math.round(window.innerWidth * 0.72)));
      const startY = Math.max(40, Math.min(window.innerHeight - 60, Math.round(window.innerHeight * 0.22)));
      wrap.style.transform = `translate3d(${startX}px,${startY}px,0)`;
      void wrap.offsetWidth;
      st = { shadow, box, wrap, tag, txt, x: startX, y: startY, scanStep: 0, idleTimer: null, hideTimer: null, pressTimer: null, rectTimer: null };
      window[STATE_KEY] = st;
    }

    if (st.hideTimer) { clearTimeout(st.hideTimer); st.hideTimer = null; }
    if (st.idleTimer) clearTimeout(st.idleTimer);
    st.idleTimer = setTimeout(() => teardown(false), 300000);

    const vw = Math.max(100, window.innerWidth || 1000);
    const vh = Math.max(100, window.innerHeight || 700);
    let nx = Number(data.x);
    let ny = Number(data.y);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) {
      nx = st.x;
      ny = st.y;
    }
    nx = Math.max(2, Math.min(vw - 2, nx));
    ny = Math.max(2, Math.min(vh - 2, ny));
    st.x = nx;
    st.y = ny;

    st.wrap.style.opacity = '1';
    st.wrap.style.transform = `translate3d(${Math.round(nx)}px,${Math.round(ny)}px,0)`;

    const label = typeof data.label === 'string' ? data.label.trim().slice(0, 48) : '';
    if (label) {
      st.txt.textContent = label;
      st.tag.classList.add('show');
    } else if (data.label === '') {
      st.tag.classList.remove('show');
    }
    st.tag.classList.toggle('flip-x', nx > vw - 170);
    st.tag.classList.toggle('flip-y', ny > vh - 58);

    if (st.rectTimer) { clearTimeout(st.rectTimer); st.rectTimer = null; }
    const rect = data.rect;
    if (rect && Number(rect.width) > 0 && Number(rect.height) > 0) {
      st.box.style.transform = `translate3d(${Math.round(rect.x)}px,${Math.round(rect.y)}px,0)`;
      st.box.style.width = `${Math.round(rect.width)}px`;
      st.box.style.height = `${Math.round(rect.height)}px`;
      st.box.style.opacity = '1';
      st.rectTimer = setTimeout(() => { st.box.style.opacity = '0'; }, 1400);
    } else if (action === 'scan' || action === 'scroll') {
      st.box.style.opacity = '0';
    }

    if (action === 'click' || action === 'dblclick' || action === 'rightclick') {
      const spawnRipple = (delay) => {
        setTimeout(() => {
          if (!st || !st.shadow) return;
          const rip = document.createElement('div');
          rip.className = 'cx-ripple' + (action === 'rightclick' ? ' right' : '');
          rip.style.setProperty('--rx', `${Math.round(nx)}px`);
          rip.style.setProperty('--ry', `${Math.round(ny)}px`);
          st.shadow.appendChild(rip);
          setTimeout(() => rip.remove(), 500);
        }, delay);
      };
      st.wrap.classList.add('is-down');
      if (st.pressTimer) clearTimeout(st.pressTimer);
      st.pressTimer = setTimeout(() => st.wrap.classList.remove('is-down'), 140);
      spawnRipple(0);
      if (action === 'dblclick') spawnRipple(110);
    }
    return { ok: true };
  }

  function elementPicker(action, labels) {
    const HOST_ID = '__cortexa_picker_host__';
    const STYLE_ID = '__cortexa_picker_cursor_style__';
    const STATE_KEY = '__CORTEXA_PICKER_STATE__';

    const cleanup = () => {
      const prev = window[STATE_KEY];
      if (prev) {
        if (prev.raf) cancelAnimationFrame(prev.raf);
        window.removeEventListener('mousemove', prev.onMove, true);
        window.removeEventListener('pointerdown', prev.onBlock, true);
        window.removeEventListener('mousedown', prev.onBlock, true);
        window.removeEventListener('pointerup', prev.onBlock, true);
        window.removeEventListener('mouseup', prev.onBlock, true);
        window.removeEventListener('click', prev.onClick, true);
        window.removeEventListener('contextmenu', prev.onCancelContext, true);
        window.removeEventListener('keydown', prev.onKey, true);
        window.removeEventListener('scroll', prev.onScroll, true);
        window.removeEventListener('resize', prev.onScroll, true);
      }
      const host = document.getElementById(HOST_ID);
      if (host) host.remove();
      const styleEl = document.getElementById(STYLE_ID);
      if (styleEl) styleEl.remove();
      window[STATE_KEY] = null;
    };

    if (action === 'stop') {
      cleanup();
      return { ok: true, active: false };
    }

    cleanup();
    const rootParent = document.documentElement || document.body;
    if (!rootParent) return { ok: false, error: 'Document not ready' };

    const texts = labels && typeof labels === 'object' ? labels : {};
    const bannerText = texts.banner || 'Click an element to select · Esc to cancel';

    const cursorStyle = document.createElement('style');
    cursorStyle.id = STYLE_ID;
    cursorStyle.setAttribute('data-cortexa-ignore', '1');
    cursorStyle.textContent = 'html, body, *, *::before, *::after { cursor: default !important; }';
    rootParent.appendChild(cursorStyle);

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.setAttribute('data-cortexa-ignore', '1');
    host.style.cssText = 'position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = [
      ':host{all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647;}',
      '.pk-layer{position:fixed;left:0;top:0;box-sizing:content-box;border-style:solid;pointer-events:none;opacity:0;}',
      '.pk-margin{border-color:rgba(246,178,107,0.58);background:transparent;}',
      '.pk-border{border-color:rgba(255,229,153,0.66);background:transparent;}',
      '.pk-padding{border-color:rgba(147,196,125,0.55);background:transparent;}',
      '.pk-content{border:0;background:rgba(111,168,220,0.62);}',
      '.pk-guide{position:fixed;pointer-events:none;opacity:0;border-color:rgba(111,168,220,0.55);}',
      '.pk-guide-h{left:0;right:0;height:0;border-top:1px dashed rgba(111,168,220,0.5);}',
      '.pk-guide-v{top:0;bottom:0;width:0;border-left:1px dashed rgba(111,168,220,0.5);}',
      '.pk-flex-wrap{position:fixed;inset:0;pointer-events:none;}',
      '.pk-flex-box{position:fixed;left:0;top:0;box-sizing:border-box;border:1.5px dashed rgba(124,58,237,0.92);pointer-events:none;}',
      '.pk-flex-item{position:fixed;left:0;top:0;box-sizing:border-box;border:1px dashed rgba(139,92,246,0.78);pointer-events:none;}',
      '.pk-flash{position:fixed;left:0;top:0;box-sizing:border-box;border:2px solid #10b981;background:rgba(16,185,129,0.2);border-radius:3px;box-shadow:0 0 0 4px rgba(16,185,129,0.22);opacity:0;pointer-events:none;transition:opacity 0.16s ease;}',
      '.pk-tip{position:fixed;left:0;top:0;max-width:360px;padding:5px 9px;border-radius:4px;background:#ffffff;border:1px solid rgba(15,23,42,0.14);color:#202124;font:500 11.5px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 4px 14px rgba(0,0,0,0.16),0 1px 2px rgba(0,0,0,0.08);opacity:0;pointer-events:none;}',
      '.pk-tip .t{color:#881280;font-weight:700;}',
      '.pk-tip .i{color:#1a1aa6;font-weight:600;}',
      '.pk-tip .c{color:#1a1aa6;}',
      '.pk-tip .s{color:#5f6368;margin-left:7px;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif;font-weight:500;}',
      '.pk-tip .d{display:inline-block;margin-left:6px;padding:0 4px;border-radius:3px;background:rgba(124,58,237,0.12);color:#6d28d9;font-size:10px;font-weight:600;vertical-align:1px;}',
      '.pk-banner{position:fixed;top:14px;left:50%;transform:translateX(-50%);display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:rgba(20,22,28,0.9);border:1px solid rgba(255,255,255,0.16);color:#ffffff;font:500 12px/1.3 -apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC","Segoe UI",sans-serif;box-shadow:0 8px 26px rgba(0,0,0,0.28);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);pointer-events:none;}',
      '.pk-dot{width:7px;height:7px;border-radius:999px;background:#1a73e8;box-shadow:0 0 8px rgba(26,115,232,0.95);}',
      '@media (prefers-color-scheme: dark){.pk-tip{background:#202124;border-color:rgba(255,255,255,0.14);color:#e8eaed;}.pk-tip .t{color:#5db0d7;}.pk-tip .i{color:#f29766;}.pk-tip .c{color:#9bbbdc;}.pk-tip .s{color:#9aa0a6;}.pk-tip .d{background:rgba(167,139,250,0.18);color:#c4b5fd;}}'
    ].join('');
    const marginEl = document.createElement('div');
    marginEl.className = 'pk-layer pk-margin';
    const borderEl = document.createElement('div');
    borderEl.className = 'pk-layer pk-border';
    const paddingEl = document.createElement('div');
    paddingEl.className = 'pk-layer pk-padding';
    const contentEl = document.createElement('div');
    contentEl.className = 'pk-layer pk-content';
    const guideTop = document.createElement('div');
    guideTop.className = 'pk-guide pk-guide-h';
    const guideBottom = document.createElement('div');
    guideBottom.className = 'pk-guide pk-guide-h';
    const guideLeft = document.createElement('div');
    guideLeft.className = 'pk-guide pk-guide-v';
    const guideRight = document.createElement('div');
    guideRight.className = 'pk-guide pk-guide-v';
    const flexWrap = document.createElement('div');
    flexWrap.className = 'pk-flex-wrap';
    const flashEl = document.createElement('div');
    flashEl.className = 'pk-flash';
    const tip = document.createElement('div');
    tip.className = 'pk-tip';
    const banner = document.createElement('div');
    banner.className = 'pk-banner';
    const bdot = document.createElement('span');
    bdot.className = 'pk-dot';
    const btxt = document.createElement('span');
    btxt.textContent = bannerText;
    banner.appendChild(bdot);
    banner.appendChild(btxt);
    shadow.appendChild(style);
    shadow.appendChild(guideTop);
    shadow.appendChild(guideBottom);
    shadow.appendChild(guideLeft);
    shadow.appendChild(guideRight);
    shadow.appendChild(marginEl);
    shadow.appendChild(borderEl);
    shadow.appendChild(paddingEl);
    shadow.appendChild(contentEl);
    shadow.appendChild(flexWrap);
    shadow.appendChild(flashEl);
    shadow.appendChild(tip);
    shadow.appendChild(banner);
    rootParent.appendChild(host);

    const esc = value => {
      try { return CSS.escape(String(value)); } catch (_) { return String(value).replace(/([^\w-])/g, '\\$1'); }
    };

    const isIgnored = el => !el || el.nodeType !== 1 || Boolean(el.closest && el.closest('[data-cortexa-ignore]'));

    const buildSelector = el => {
      const doc = el.ownerDocument || document;
      try {
        if (el.id && doc.querySelectorAll('#' + esc(el.id)).length === 1) return '#' + esc(el.id);
        const testId = el.getAttribute && (el.getAttribute('data-testid') || el.getAttribute('data-test'));
        if (testId) {
          const attr = el.hasAttribute('data-testid') ? 'data-testid' : 'data-test';
          const cand = `[${attr}="${String(testId).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
          if (doc.querySelectorAll(cand).length === 1) return cand;
        }
        const nameAttr = el.getAttribute && el.getAttribute('name');
        const tag = el.tagName.toLowerCase();
        if (nameAttr && ['input', 'select', 'textarea', 'button', 'form'].includes(tag)) {
          const cand = `${tag}[name="${String(nameAttr).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
          if (doc.querySelectorAll(cand).length === 1) return cand;
        }
        const parts = [];
        let node = el;
        while (node && node.nodeType === 1 && parts.length < 7) {
          if (node !== el && node.id && doc.querySelectorAll('#' + esc(node.id)).length === 1) {
            parts.unshift('#' + esc(node.id));
            break;
          }
          let seg = node.tagName.toLowerCase();
          const cls = Array.from(node.classList || []).filter(c => c && c.length <= 36 && !/^[0-9]/.test(c)).slice(0, 2);
          if (cls.length && node === el) {
            const withCls = seg + '.' + cls.map(esc).join('.');
            if (doc.querySelectorAll(withCls).length === 1) return withCls;
          }
          const parent = node.parentElement;
          if (parent) {
            const same = Array.from(parent.children).filter(c => c.tagName === node.tagName);
            if (same.length > 1) seg += `:nth-of-type(${same.indexOf(node) + 1})`;
          }
          parts.unshift(seg);
          node = parent;
        }
        return parts.join(' > ');
      } catch (_) {
        return el.tagName ? el.tagName.toLowerCase() : '';
      }
    };

    const hitAt = (cx, cy) => {
      let list = [];
      try { list = document.elementsFromPoint(cx, cy) || []; } catch (_) { list = []; }
      let el = list.find(node => !isIgnored(node)) || null;
      let ox = 0;
      let oy = 0;
      let frameIndex = -1;
      if (el && (el.tagName === 'IFRAME' || el.tagName === 'FRAME')) {
        try {
          const sub = el.contentDocument;
          if (sub) {
            const fr = el.getBoundingClientRect();
            const fs = getComputedStyle(el);
            const fx = fr.left + (el.clientLeft || 0) + (parseFloat(fs.paddingLeft) || 0);
            const fy = fr.top + (el.clientTop || 0) + (parseFloat(fs.paddingTop) || 0);
            const inner = sub.elementFromPoint(cx - fx, cy - fy);
            if (inner && inner.nodeType === 1) {
              const all = Array.from(document.querySelectorAll('iframe,frame'));
              frameIndex = all.indexOf(el);
              el = inner;
              ox = fx;
              oy = fy;
            }
          }
        } catch (_) { }
      }
      return el ? { el, ox, oy, frameIndex } : null;
    };

    const num = v => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0; };
    const hideAll = () => {
      marginEl.style.opacity = '0';
      borderEl.style.opacity = '0';
      paddingEl.style.opacity = '0';
      contentEl.style.opacity = '0';
      guideTop.style.opacity = '0';
      guideBottom.style.opacity = '0';
      guideLeft.style.opacity = '0';
      guideRight.style.opacity = '0';
      flexWrap.textContent = '';
      tip.style.opacity = '0';
    };
    const setBand = (node, x, y, innerW, innerH, top, right, bottom, left, show) => {
      if (!show) { node.style.opacity = '0'; return; }
      node.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
      node.style.width = `${Math.max(0, innerW)}px`;
      node.style.height = `${Math.max(0, innerH)}px`;
      node.style.borderWidth = `${top}px ${right}px ${bottom}px ${left}px`;
      node.style.opacity = '1';
    };

    const st = {
      current: null,
      lastX: -1,
      lastY: -1,
      raf: 0,
      render() {
        st.raf = 0;
        const hit = st.current;
        if (!hit || !hit.el || !hit.el.isConnected) {
          hideAll();
          return;
        }
        const el = hit.el;
        const rect = el.getBoundingClientRect();
        const x = hit.ox + rect.left;
        const y = hit.oy + rect.top;
        const w = Math.max(0, rect.width);
        const h = Math.max(0, rect.height);
        if (w <= 0 && h <= 0) {
          hideAll();
          return;
        }
        const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
        let cs = null;
        try { cs = win.getComputedStyle(el); } catch (_) { cs = null; }
        const mt = cs ? num(cs.marginTop) : 0;
        const mr = cs ? num(cs.marginRight) : 0;
        const mb = cs ? num(cs.marginBottom) : 0;
        const ml = cs ? num(cs.marginLeft) : 0;
        const bt = cs ? num(cs.borderTopWidth) : 0;
        const br = cs ? num(cs.borderRightWidth) : 0;
        const bb = cs ? num(cs.borderBottomWidth) : 0;
        const bl = cs ? num(cs.borderLeftWidth) : 0;
        const pt = cs ? num(cs.paddingTop) : 0;
        const pr = cs ? num(cs.paddingRight) : 0;
        const pb = cs ? num(cs.paddingBottom) : 0;
        const pl = cs ? num(cs.paddingLeft) : 0;

        const padBoxW = Math.max(0, w - bl - br);
        const padBoxH = Math.max(0, h - bt - bb);
        const contentW = Math.max(0, padBoxW - pl - pr);
        const contentH = Math.max(0, padBoxH - pt - pb);
        const contentX = x + bl + pl;
        const contentY = y + bt + pt;

        setBand(marginEl, x - ml, y - mt, w, h, mt, mr, mb, ml, mt + mr + mb + ml > 0);
        setBand(borderEl, x, y, padBoxW, padBoxH, bt, br, bb, bl, bt + br + bb + bl > 0);
        setBand(paddingEl, x + bl, y + bt, contentW, contentH, pt, pr, pb, pl, pt + pr + pb + pl > 0);

        contentEl.style.transform = `translate3d(${Math.round(contentX)}px,${Math.round(contentY)}px,0)`;
        contentEl.style.width = `${contentW}px`;
        contentEl.style.height = `${contentH}px`;
        contentEl.style.opacity = contentW > 0 && contentH > 0 ? '1' : '0';

        guideTop.style.transform = `translate3d(0,${Math.round(y)}px,0)`;
        guideBottom.style.transform = `translate3d(0,${Math.round(y + h)}px,0)`;
        guideLeft.style.transform = `translate3d(${Math.round(x)}px,0,0)`;
        guideRight.style.transform = `translate3d(${Math.round(x + w)}px,0,0)`;
        guideTop.style.opacity = '1';
        guideBottom.style.opacity = '1';
        guideLeft.style.opacity = '1';
        guideRight.style.opacity = '1';

        const display = cs ? String(cs.display || '') : '';
        const isFlex = display === 'flex' || display === 'inline-flex';
        const isGrid = display === 'grid' || display === 'inline-grid';
        flexWrap.textContent = '';
        if (isFlex || isGrid) {
          const fb = document.createElement('div');
          fb.className = 'pk-flex-box';
          fb.style.transform = `translate3d(${Math.round(contentX)}px,${Math.round(contentY)}px,0)`;
          fb.style.width = `${contentW}px`;
          fb.style.height = `${contentH}px`;
          flexWrap.appendChild(fb);
          const children = el.children || [];
          const cap = Math.min(children.length, 32);
          for (let i = 0; i < cap; i++) {
            const cr = children[i].getBoundingClientRect();
            if (cr.width <= 0 || cr.height <= 0) continue;
            const fi = document.createElement('div');
            fi.className = 'pk-flex-item';
            fi.style.transform = `translate3d(${Math.round(hit.ox + cr.left)}px,${Math.round(hit.oy + cr.top)}px,0)`;
            fi.style.width = `${cr.width}px`;
            fi.style.height = `${cr.height}px`;
            flexWrap.appendChild(fi);
          }
        }

        const tag = el.tagName.toLowerCase();
        const id = el.id ? '#' + el.id.slice(0, 28) : '';
        const cls = Array.from(el.classList || []).slice(0, 2).map(c => '.' + c.slice(0, 24)).join('');
        tip.textContent = '';
        const sTag = document.createElement('span'); sTag.className = 't'; sTag.textContent = tag; tip.appendChild(sTag);
        if (id) { const sId = document.createElement('span'); sId.className = 'i'; sId.textContent = id; tip.appendChild(sId); }
        if (cls) { const sCls = document.createElement('span'); sCls.className = 'c'; sCls.textContent = cls; tip.appendChild(sCls); }
        const sDim = document.createElement('span'); sDim.className = 's'; sDim.textContent = `${Math.round(w)} × ${Math.round(h)}`; tip.appendChild(sDim);
        if (isFlex || isGrid) {
          const sDisp = document.createElement('span');
          sDisp.className = 'd';
          sDisp.textContent = isFlex ? 'flex' : 'grid';
          tip.appendChild(sDisp);
        }

        const topEdge = y - mt;
        const bottomEdge = y + h + mb;
        const tipW = Math.min(360, tip.offsetWidth || 200);
        const tipH = tip.offsetHeight || 28;
        const tipY = topEdge > tipH + 10 ? topEdge - tipH - 6 : Math.min(window.innerHeight - tipH - 6, bottomEdge + 6);
        const tipX = Math.max(6, Math.min(window.innerWidth - tipW - 6, x));
        tip.style.transform = `translate3d(${Math.round(tipX)}px,${Math.round(tipY)}px,0)`;
        tip.style.opacity = '1';
      },
      schedule() {
        if (!st.raf) st.raf = requestAnimationFrame(st.render);
      },
      onMove(event) {
        st.lastX = event.clientX;
        st.lastY = event.clientY;
        st.current = hitAt(event.clientX, event.clientY);
        st.schedule();
      },
      onScroll() {
        if (st.lastX >= 0 && st.lastY >= 0) st.current = hitAt(st.lastX, st.lastY);
        st.schedule();
      },
      onBlock(event) {
        event.preventDefault();
        event.stopPropagation();
        if (event.stopImmediatePropagation) event.stopImmediatePropagation();
      },
      onCancelContext(event) {
        event.preventDefault();
        event.stopPropagation();
        cleanup();
        try { chrome.runtime.sendMessage({ type: 'CORTEXA_PICKER_CANCELLED' }).catch(() => { }); } catch (_) { }
      },
      onKey(event) {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (event.stopImmediatePropagation) event.stopImmediatePropagation();
          cleanup();
          try { chrome.runtime.sendMessage({ type: 'CORTEXA_PICKER_CANCELLED' }).catch(() => { }); } catch (_) { }
        }
      },
      onClick(event) {
        event.preventDefault();
        event.stopPropagation();
        if (event.stopImmediatePropagation) event.stopImmediatePropagation();
        const hit = hitAt(event.clientX, event.clientY) || st.current;
        if (!hit || !hit.el) {
          cleanup();
          try { chrome.runtime.sendMessage({ type: 'CORTEXA_PICKER_CANCELLED' }).catch(() => { }); } catch (_) { }
          return;
        }
        const el = hit.el;
        const rect = el.getBoundingClientRect();
        const tag = el.tagName.toLowerCase();
        const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160);
        const id = el.id ? String(el.id).slice(0, 80) : '';
        const classes = Array.from(el.classList || []).slice(0, 6).map(c => String(c).slice(0, 48));
        const inputType = el.getAttribute('type') ? String(el.getAttribute('type')).toLowerCase().slice(0, 32) : '';
        const isPwd = tag === 'input' && inputType === 'password';
        let value = '';
        if (!isPwd && (tag === 'input' || tag === 'textarea' || tag === 'select') && typeof el.value === 'string') {
          value = el.value.slice(0, 120);
        } else if (isPwd && el.value) {
          value = '[password]';
        }
        let html = '';
        try {
          html = String(el.outerHTML || '').replace(/\s+/g, ' ').trim().slice(0, 360);
        } catch (_) { html = ''; }
        const ariaLabel = String(el.getAttribute('aria-label') || '').trim().slice(0, 100);
        const placeholder = String(el.getAttribute('placeholder') || '').trim().slice(0, 100);
        const snippet = (text || ariaLabel || placeholder || value || '').slice(0, 28);
        const label = id
          ? `${tag}#${id}`
          : snippet
            ? `${tag} "${snippet}${snippet.length >= 28 ? '…' : ''}"`
            : classes.length
              ? `${tag}.${classes[0]}`
              : tag;
        const payload = {
          tag,
          id,
          classes,
          selector: buildSelector(el),
          frameIndex: hit.frameIndex,
          text,
          ariaLabel,
          role: String(el.getAttribute('role') || '').slice(0, 40),
          name: String(el.getAttribute('name') || '').slice(0, 60),
          type: inputType,
          placeholder,
          href: String(el.getAttribute('href') || '').slice(0, 180),
          value,
          outerHTML: html,
          label,
          rect: {
            x: Math.round(hit.ox + rect.left),
            y: Math.round(hit.oy + rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height)
          },
          url: location.href.slice(0, 300),
          title: String(document.title || '').slice(0, 120)
        };
        hideAll();
        flashEl.style.transform = `translate3d(${Math.round(hit.ox + rect.left)}px,${Math.round(hit.oy + rect.top)}px,0)`;
        flashEl.style.width = `${Math.max(2, Math.round(rect.width))}px`;
        flashEl.style.height = `${Math.max(2, Math.round(rect.height))}px`;
        flashEl.style.opacity = '1';
        window.removeEventListener('mousemove', st.onMove, true);
        window.removeEventListener('click', st.onClick, true);
        setTimeout(cleanup, 180);
        try { chrome.runtime.sendMessage({ type: 'CORTEXA_ELEMENT_PICKED', element: payload }).catch(() => { }); } catch (_) { }
      }
    };

    window[STATE_KEY] = st;
    window.addEventListener('mousemove', st.onMove, true);
    window.addEventListener('pointerdown', st.onBlock, true);
    window.addEventListener('mousedown', st.onBlock, true);
    window.addEventListener('pointerup', st.onBlock, true);
    window.addEventListener('mouseup', st.onBlock, true);
    window.addEventListener('click', st.onClick, true);
    window.addEventListener('contextmenu', st.onCancelContext, true);
    window.addEventListener('keydown', st.onKey, true);
    window.addEventListener('scroll', st.onScroll, true);
    window.addEventListener('resize', st.onScroll, true);
    return { ok: true, active: true };
  }

  self.CORTEXA_PAGEFN = {
    domQuery,
    pageText,
    pageStorage,
    collectEndpoints,
    cursorControl,
    elementPicker
  };
})();
