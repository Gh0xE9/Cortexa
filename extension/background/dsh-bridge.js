(function () {
  'use strict';
  if (self.CORTEXA_DSH) return;

  const { L, abortError, raceAbort, timeoutSignal, withTimeout } = self.CORTEXA_COMMON;

  const CONFIG_KEY = 'cortexa_agent';
  const LEGACY_CONFIG_KEYS = ['nxe_agent', 'mapus_agent'];
  const DEFAULTS = {
    backend: 'builtin',
    dshUrl: 'http://127.0.0.1:7356',
    dshToken: '',
    dshProvider: '',
    dshModel: ''
  };
  const TURN_PATH = '/v1/turn';
  const RPC_PATH = '/v1/rpc';
  const CANCEL_PATH = '/v1/cancel';
  const HEALTH_PATH = '/v1/health';
  const TOOLS_PATH = '/v1/tools';
  const MODELS_PATH = '/v1/models';
  const REFRESH_PATH = '/v1/refresh';
  const BRIDGE_NAMES = ['cortexa-bridge', 'dsh-mapus'];
  const META_TIMEOUT_MS = 5000;
  const REFRESH_TIMEOUT_MS = 20000;
  // 工具自身最长可跑 60s，服务端超时 90s，回传必须留出余量，否则合法调用会拿不到结果
  const RPC_TIMEOUT_MS = 95000;
  const CANCEL_TIMEOUT_MS = 5000;

  // conversation -> { turnId }
  const turns = new Map();

  function normalizeBase(url) {
    const text = String(url || '').trim() || DEFAULTS.dshUrl;
    return text.replace(/\/+$/, '');
  }

  async function readConfig() {
    let stored = {};
    try {
      const data = await chrome.storage.local.get([CONFIG_KEY, ...LEGACY_CONFIG_KEYS]);
      stored = (data && data[CONFIG_KEY]) || {};
      for (const key of LEGACY_CONFIG_KEYS) {
        if (Object.keys(stored).length) break;
        if (data && data[key]) stored = data[key];
      }
    } catch (_) {
      stored = {};
    }
    return {
      ...DEFAULTS,
      backend: stored.backend === 'dsh' ? 'dsh' : 'builtin',
      dshUrl: normalizeBase(stored.dshUrl),
      dshToken: typeof stored.dshToken === 'string' ? stored.dshToken : '',
      dshProvider: typeof stored.dshProvider === 'string' ? stored.dshProvider.trim() : '',
      dshModel: typeof stored.dshModel === 'string' ? stored.dshModel.trim() : '',
      systemPrompt: typeof stored.systemPrompt === 'string' ? stored.systemPrompt : '',
      autoContext: stored.autoContext !== false,
      confirmRisky: stored.confirmRisky !== false,
      approvalMode: stored.approvalMode === 'turbo' || stored.confirmRisky === false
        ? 'turbo'
        : stored.approvalMode === 'auto'
          ? 'auto'
          : 'review'
    };
  }

  function headers(config, json = true) {
    const out = {};
    if (json) out['Content-Type'] = 'application/json';
    if (config && config.dshToken) out['X-Cortexa-Token'] = config.dshToken;
    return out;
  }

  function fail(message) {
    return new Error(message);
  }

  function errorText(error) {
    if (!error) return '';
    if (error.name === 'TimeoutError') return L('请求超时', 'request timed out');
    return error.message || String(error);
  }

  async function siteOf(tabId) {
    try {
      const tab = tabId !== undefined && tabId !== null
        ? await chrome.tabs.get(Number(tabId))
        : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
      if (!tab) return { origin: '', title: '' };
      let origin = '';
      try {
        origin = new URL(tab.url || '').origin;
      } catch (_) {
        origin = String(tab.url || '').slice(0, 60);
      }
      return { origin, title: tab.title || '' };
    } catch (_) {
      return { origin: '', title: '' };
    }
  }

  function messageText(message) {
    if (!message) return '';
    if (typeof message.content === 'string') return message.content;
    if (!Array.isArray(message.parts)) return '';
    return message.parts
      .map(part => (part && part.type === 'text' && typeof part.text === 'string' ? part.text : ''))
      .join('');
  }

  // 用户自定义的系统提示优先，没写就用内置默认提示
  function defaultSystemPrompt() {
    const agent = self.CORTEXA_AGENT;
    if (agent && typeof agent.defaultSystemPrompt === 'string' && agent.defaultSystemPrompt.trim()) {
      return agent.defaultSystemPrompt;
    }
    return '';
  }

  // 与内置后端 historyMessages() 保持一致：把工具调用摘要成文本一起回传，避免桥接模式丢观察历史
  function historyContent(item) {
    const text = messageText(item).slice(0, 2000);
    const tools = Array.isArray(item.tools) ? item.tools.filter(tool => tool && tool.name) : [];
    if (!tools.length) return text;
    const toolLines = tools.map(tool => {
      const preview = typeof tool.preview === 'string' && tool.preview ? tool.preview.slice(0, 600) : '';
      const status = tool.ok === false ? '失败' : '成功';
      return `[工具 ${tool.name} (${status})${preview ? ': ' + preview : ''}]`;
    }).join('\n');
    return [toolLines, text].filter(Boolean).join('\n\n').slice(0, 8000);
  }

  // 桥接的错误体形如 {ok:false, error, code, hint}，这里翻译成用户看得懂、可操作的话
  function bridgeErrorMessage(status, body, text) {
    const code = body && typeof body.code === 'string' ? body.code : '';
    const hint = body && typeof body.hint === 'string' ? body.hint : '';
    const detail = body && typeof body.error === 'string' ? body.error : '';
    if (code === 'forbidden_host' || code === 'forbidden_origin') {
      return L(
        'Cortexa Bridge 只接受来自 127.0.0.1 / localhost 的请求，请把设置里的桥地址改回 http://127.0.0.1:7356 后重试。',
        'Cortexa Bridge only accepts requests from 127.0.0.1 / localhost. Set the bridge address back to http://127.0.0.1:7356 and retry.'
      );
    }
    const message = hint || detail || clip(text, 200);
    return L(
      `Cortexa Bridge 返回 ${status}${message ? '：' + message : ''}`,
      `Cortexa Bridge returned ${status}${message ? ': ' + message : ''}`
    );
  }

  const UNDETECTED = /\s*\((not detected|未检测到)\)\s*$/i;

  function normalizeProviders(list) {
    return (Array.isArray(list) ? list : [])
      .filter(p => p && p.id && p.available !== false && !UNDETECTED.test(String(p.name || '')))
      .map(p => ({ ...p, name: String(p.name || p.id).replace(UNDETECTED, ''), models: Array.isArray(p.models) ? p.models : [] }));
  }

  function hash(text) {
    let value = 0;
    const input = String(text || '');
    for (let index = 0; index < input.length; index++) {
      value = (value * 31 + input.charCodeAt(index)) | 0;
    }
    return (value >>> 0).toString(36);
  }

  function conversationId(sessionId, site, messages) {
    if (sessionId) return String(sessionId);
    const first = (messages || []).find(item => item && item.role === 'user');
    return `${site.origin || 'unknown'}#${hash(messageText(first).slice(0, 200))}`;
  }

  function clip(value, limit) {
    const text = String(value === undefined || value === null ? '' : value);
    return text.length > limit ? text.slice(0, limit) + `…[${text.length} chars]` : text;
  }

  function preview(value) {
    if (value === undefined) return '{"ok":true}';
    if (typeof value === 'string') return clip(value, 400);
    try {
      return clip(JSON.stringify(value), 400);
    } catch (_) {
      return clip(String(value), 400);
    }
  }

  function toolDefinitions() {
    const agent = self.CORTEXA_AGENT;
    try {
      if (agent && typeof agent.toolDefinitions === 'function') return agent.toolDefinitions();
      if (agent && typeof agent.toolList === 'function') return agent.toolList();
    } catch (_) { }
    return [];
  }

  async function runTool(name, args, tabId, ctx) {
    const agent = self.CORTEXA_AGENT;
    if (!agent || (typeof agent.executeTool !== 'function' && typeof agent.runTool !== 'function')) {
      return { error: L('工具表未就绪，请重新加载扩展', 'Tool registry is not ready; reload the extension') };
    }
    const tool = String(name || '').trim();
    if (!tool) return { error: L('工具名为空', 'Empty tool name') };
    const params = args && typeof args === 'object' ? args : {};
    try {
      const result = typeof agent.executeTool === 'function'
        ? await agent.executeTool(tool, params, tabId, ctx || {})
        : await agent.runTool(tool, params, tabId, ctx || {});
      return result === undefined ? { ok: true } : result;
    } catch (error) {
      if (error && error.name === 'AbortError') throw error;
      return { error: error && error.message ? error.message : String(error) };
    }
  }

  async function postJson(url, config, payload, signal) {
    const response = await fetch(url, {
      method: 'POST',
      headers: headers(config),
      body: JSON.stringify(payload),
      signal,
      credentials: 'omit',
      cache: 'no-store'
    });
    const text = await response.text().catch(() => '');
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch (_) {
      parsed = null;
    }
    return { ok: response.ok, status: response.status, body: parsed, text };
  }

  async function postCancel(base, config, conversation, turnId) {
    const payload = { turnId: turnId || undefined, sessionId: conversation, conversation, reason: 'user' };
    try {
      return await postJson(base + CANCEL_PATH, config, payload, timeoutSignal(CANCEL_TIMEOUT_MS));
    } catch (_) {
      return null;
    }
  }

  async function run(options) {
    let conversation = '';
    try {
      return await runTracked(options || {}, value => {
        conversation = value;
        turns.set(value, { turnId: '' });
      });
    } finally {
      if (conversation) turns.delete(conversation);
    }
  }

  async function runTracked({ tabId, messages, sessionId, emit, signal, confirm, confirmRisky, approvalMode }, track) {
    const config = await readConfig();
    const base = normalizeBase(config.dshUrl);
    const say = typeof emit === 'function' ? emit : () => { };
    const list = Array.isArray(messages) ? messages : [];
    const lastUser = [...list].reverse().find(item => item && item.role === 'user');
    const prompt = messageText(lastUser).trim();
    if (!prompt) throw fail(L('消息为空', 'Message is empty'));
    if (signal && signal.aborted) throw abortError();
    const site = await siteOf(tabId);
    const conversation = conversationId(sessionId, site, list);
    track(conversation);
    const turn = turns.get(conversation) || { turnId: '' };

    let cancelSent = false;
    const onAbort = () => {
      if (cancelSent) return;
      cancelSent = true;
      postCancel(base, config, conversation, turn.turnId);
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    try {
      let context = null;
      if (config.autoContext !== false && self.CORTEXA_AGENT && typeof self.CORTEXA_AGENT.buildContext === 'function') {
        try {
          context = await self.CORTEXA_AGENT.buildContext(tabId);
        } catch (_) {
          context = null;
        }
      }

      const history = list
        .slice(0, list.lastIndexOf(lastUser))
        .filter(item => item && item.role)
        .map(item => ({ role: item.role, content: historyContent(item) }))
        .filter(item => item.content);

      const startedAt = Date.now();
      let response;
      try {
        response = await fetch(base + TURN_PATH, {
          method: 'POST',
          headers: headers(config),
          body: JSON.stringify({
            sessionId: conversation,
            conversation,
            prompt,
            systemPrompt: config.systemPrompt.trim() || defaultSystemPrompt(),
            history,
            context,
            tools: toolDefinitions(),
            ...(config.dshProvider ? { provider: config.dshProvider } : {}),
            ...(config.dshModel ? { model: config.dshModel } : {})
          }),
          signal,
          credentials: 'omit',
          cache: 'no-store'
        });
      } catch (error) {
        if (error && error.name === 'AbortError') throw error;
        throw fail(L(
          `连不上 Cortexa Bridge 本地桥接（${base}）：请确认本地桥接已启动；原始错误：${errorText(error)}`,
          `Cannot reach Cortexa Bridge at ${base}: make sure the local bridge is running. Original error: ${errorText(error)}`
        ));
      }

      if (response.status === 401) {
        throw fail(L(
          'Cortexa Bridge 拒绝了请求：Token 不正确。请把本地桥接启动时打印的 Token 填到 设置 → 智能体模型 里。',
          'Cortexa Bridge rejected the request: invalid token. Paste the token printed by the bridge at startup into Settings → Agent model.'
        ));
      }
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        let body = null;
        try { body = text ? JSON.parse(text) : null; } catch (_) { body = null; }
        throw fail(bridgeErrorMessage(response.status, body, text));
      }
      if (!response.body) {
        throw fail(L('Cortexa Bridge 没有返回事件流', 'Cortexa Bridge did not return an event stream'));
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let answer = '';
      let usage = null;
      let steps = 0;
      let budget = 0;
      let step = 0;
      let terminal = null;
      const pending = [];
      // 工具结果回传失败要留痕，轮次结束时给用户可见反馈
      const rpcFailures = [];

      const settleTool = async event => {
        const id = String(event.id || '');
        const name = String(event.tool || event.name || '');
        const args = event.args && typeof event.args === 'object' ? event.args : {};
        say({ type: 'tool', id, name, args, step });
        const began = Date.now();
        const effectiveMode = approvalMode || config.approvalMode;
        const result = await raceAbort(runTool(name, args, tabId, { signal, confirm, confirmRisky, approvalMode: effectiveMode }), signal);
        if (signal && signal.aborted) throw abortError();
        const ok = !result || !result.error;
        say({
          type: 'tool_result',
          id,
          name,
          ok,
          preview: preview(result),
          step,
          ms: Date.now() - began
        });
        pending.push(
          postJson(base + RPC_PATH, config, {
            id,
            ok,
            result,
            error: ok ? undefined : String((result && result.error) || L('工具执行失败', 'Tool failed')),
            turnId: turn.turnId || undefined,
            sessionId: conversation,
            conversation
          }, withTimeout(signal, RPC_TIMEOUT_MS)).catch(error => {
            // 回传失败不打断整轮，但必须记录下来，不能静默吞掉
            rpcFailures.push({
              id,
              name,
              message: errorText(error) || L('未知错误', 'unknown error')
            });
            return null;
          })
        );
      };

      const handle = async event => {
        if (!event || typeof event !== 'object') return;
        switch (event.type) {
          case 'hello':
            if (event.turnId) turn.turnId = String(event.turnId);
            return;
          case 'step': {
            step = Number(event.index) || step + 1;
            steps = Math.max(steps, step);
            budget = Number(event.total) || budget;
            say({ type: 'step', index: step, total: budget, used: Math.max(0, step - 1) });
            return;
          }
          case 'delta': {
            answer += event.text || '';
            say({ type: 'delta', text: event.text || '' });
            return;
          }
          case 'reasoning':
            say({ type: 'reasoning', text: event.text || '', step });
            return;
          case 'rpc':
          case 'tool_request':
            await settleTool(event);
            return;
          case 'done':
          case 'error':
          case 'aborted':
            terminal = event;
            return;
          default:
            return;
        }
      };

      const handleLine = async line => {
        const raw = line.trim();
        if (!raw) return;
        let event;
        try {
          event = JSON.parse(raw);
        } catch (_) {
          return;
        }
        await handle(event);
      };

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let index;
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 1);
          await handleLine(line);
        }
      }
      buffer += decoder.decode();
      for (const line of buffer.split('\n')) await handleLine(line);
      if (pending.length) await Promise.allSettled(pending);

      if (!terminal) {
        if (signal && signal.aborted) throw abortError();
        throw fail(L('Cortexa Bridge 事件流意外结束', 'Bridge stream ended unexpectedly'));
      }
      if (terminal.answer && !answer) answer = String(terminal.answer);
      if (terminal.usage) usage = terminal.usage;
      if (terminal.type === 'error') {
        throw fail(terminal.message || L('Cortexa Bridge 执行失败', 'Cortexa Bridge turn failed'));
      }
      if (terminal.type === 'aborted') throw abortError(terminal.message || undefined);

      // 回传失败要让用户看得见，但整轮不崩掉
      if (rpcFailures.length) {
        const names = rpcFailures.map(item => item.name || 'tool').join('、');
        const note = L(
          `\n\n> 有 ${rpcFailures.length} 个浏览器工具结果没能回传给本地桥接（${names}），本轮其余内容仍然有效。\n`,
          `\n\n> ${rpcFailures.length} browser tool result(s) could not be returned to the local bridge (${names}). The rest of this turn is still valid.\n`
        );
        answer += note;
        say({ type: 'delta', text: note });
      }

      const exhausted = Boolean(terminal.exhausted);
      return {
        answer,
        usage,
        steps,
        budget: Number(terminal.budget) || budget || steps || 0,
        exhausted,
        // 桥接明确回报步数用尽时，侧边栏才显示「已用满 N 步 · 继续执行」
        budgetExhausted: exhausted,
        stuck: false,
        context: terminal.context ? terminal.context : context,
        elapsed: Date.now() - startedAt,
        rpcErrors: rpcFailures
      };
    } finally {
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }

  async function cancel(target) {
    const conversation = target && typeof target === 'object'
      ? String(target.sessionId || target.conversation || '')
      : String(target || '');
    if (!conversation) return false;
    const config = await readConfig();
    const turn = turns.get(conversation);
    const turnId = (target && typeof target === 'object' && target.turnId) || (turn && turn.turnId) || '';
    await postCancel(normalizeBase(config.dshUrl), config, conversation, turnId);
    return true;
  }

  async function resolvePatchedConfig(patch) {
    const stored = await readConfig();
    const config = { ...stored, ...(patch || {}) };
    config.dshUrl = normalizeBase(config.dshUrl);
    if (patch && typeof patch.dshToken === 'string' && patch.dshToken === '') config.dshToken = stored.dshToken;
    return config;
  }

  async function testConnection(patch) {
    const config = await resolvePatchedConfig(patch);
    try {
      const health = await fetch(config.dshUrl + HEALTH_PATH, {
        headers: headers(config, false),
        cache: 'no-store',
        credentials: 'omit',
        signal: timeoutSignal(META_TIMEOUT_MS)
      });
      if (!health.ok) {
        return { ok: false, error: L(`本地桥接健康检查返回 ${health.status}`, `Bridge health check returned ${health.status}`) };
      }
      const info = await health.json().catch(() => null);
      if (!info || !BRIDGE_NAMES.includes(info.name)) {
        const name = (info && info.name) || L('未知服务', 'unknown service');
        return {
          ok: false,
          error: L(`该地址不是 Cortexa Bridge 本地桥接（${name}）`, `This address is not a Cortexa Bridge (${name})`)
        };
      }
      if (info.authRequired && !config.dshToken) {
        return {
          ok: false,
          error: L('本地桥接要求 Token，但设置里还没有填写', 'The bridge requires a token, but none is configured in Settings')
        };
      }
      const catalog = await fetch(config.dshUrl + TOOLS_PATH, {
        headers: headers(config, false),
        cache: 'no-store',
        credentials: 'omit',
        signal: timeoutSignal(META_TIMEOUT_MS)
      });
      if (catalog.status === 401) return { ok: false, error: L('Token 不正确', 'Invalid token') };
      if (!catalog.ok) {
        return { ok: false, error: L(`工具接口返回 ${catalog.status}`, `Tools endpoint returned ${catalog.status}`) };
      }
      const surface = await catalog.json().catch(() => null);
      const count = surface && Array.isArray(surface.tools) ? surface.tools.length : 0;
      return {
        ok: true,
        url: config.dshUrl,
        tools: count,
        uptimeMs: info.uptimeMs,
        version: info.version,
        protocol: info.protocol
      };
    } catch (error) {
      return { ok: false, error: L(`连不上 ${config.dshUrl}：${errorText(error)}`, `Cannot reach ${config.dshUrl}: ${errorText(error)}`) };
    }
  }

  async function listModels(patch) {
    const config = await resolvePatchedConfig(patch);
    try {
      const response = await fetch(config.dshUrl + MODELS_PATH, {
        headers: headers(config, false),
        cache: 'no-store',
        credentials: 'omit',
        signal: timeoutSignal(META_TIMEOUT_MS)
      });
      if (response.status === 401) return { ok: false, error: L('Token 不正确', 'Invalid token') };
      if (response.status === 404) {
        return {
          ok: false,
          error: L('本地桥接版本太旧，没有 /v1/models：请更新并重启 Cortexa Bridge', 'The bridge is too old (no /v1/models): update and restart Cortexa Bridge')
        };
      }
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        let body = null;
        try { body = text ? JSON.parse(text) : null; } catch (_) { body = null; }
        return { ok: false, error: bridgeErrorMessage(response.status, body, text) };
      }
      const data = await response.json().catch(() => null);
      if (!data || !Array.isArray(data.providers)) {
        return { ok: false, error: L('本地桥接返回的模型目录格式不对', 'The bridge returned a malformed model catalog') };
      }
      return { ok: true, providers: normalizeProviders(data.providers), current: data.current || null, note: data.note || '' };
    } catch (error) {
      return { ok: false, error: L(`连不上 ${config.dshUrl}：${errorText(error)}`, `Cannot reach ${config.dshUrl}: ${errorText(error)}`) };
    }
  }

  // 手动重新探测后端：桥接侧有 30s 缓存，只有 POST /v1/refresh 能强制重新探测
  async function refreshProviders(patch) {
    const config = await resolvePatchedConfig(patch);
    try {
      const response = await postJson(config.dshUrl + REFRESH_PATH, config, {}, timeoutSignal(REFRESH_TIMEOUT_MS));
      if (response.status === 401) return { ok: false, error: L('Token 不正确', 'Invalid token') };
      if (response.status === 404) {
        return {
          ok: false,
          error: L('本地桥接版本太旧，没有 /v1/refresh：请更新并重启 Cortexa Bridge', 'The bridge is too old (no /v1/refresh): update and restart Cortexa Bridge')
        };
      }
      if (!response.ok) {
        return { ok: false, error: bridgeErrorMessage(response.status, response.body, response.text) };
      }
      const data = response.body;
      if (!data || !Array.isArray(data.providers)) {
        return { ok: false, error: L('本地桥接返回的模型目录格式不对', 'The bridge returned a malformed model catalog') };
      }
      return { ok: true, providers: normalizeProviders(data.providers), current: data.current || null, refreshed: true };
    } catch (error) {
      return { ok: false, error: L(`连不上 ${config.dshUrl}：${errorText(error)}`, `Cannot reach ${config.dshUrl}: ${errorText(error)}`) };
    }
  }

  self.CORTEXA_DSH = {
    readConfig,
    run,
    cancel,
    runTool,
    testConnection,
    listModels,
    refreshProviders,
    conversationId,
    normalizeBase
  };
})();
