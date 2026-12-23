(function () {
  'use strict';
  if (self.CORTEXA_AGENT) return;

  const { L, abortError, raceAbort } = self.CORTEXA_COMMON;

  const CONFIG_KEY = 'cortexa_agent';
  // 历史存储键：依次回退读取，读到后迁移到当前键并删除旧键，避免升级后数据失联
  const LEGACY_CONFIG_KEYS = ['nxe_agent', 'mapus_agent'];
  const SESSIONS_KEY = 'cortexa_agent_sessions';
  const LEGACY_SESSIONS_KEYS = ['mapus_agent_sessions'];
  const PROFILES_KEY = 'cortexa_model_profiles';
  const LEGACY_PROFILES_KEY = 'mapus_model_profiles';
  const ACTIVE_PROFILE_KEY = 'cortexa_active_profile';
  const THEME_KEY = 'cortexa_theme';
  const LEGACY_THEME_KEYS = ['mapus_theme'];
  // 备份覆盖的存储键：模型配置、模型档案、会话记录与界面偏好
  const DATA_BACKUP_KEYS = [
    CONFIG_KEY, ...LEGACY_CONFIG_KEYS, SESSIONS_KEY, ...LEGACY_SESSIONS_KEYS,
    PROFILES_KEY, LEGACY_PROFILES_KEY, ACTIVE_PROFILE_KEY,
    THEME_KEY, ...LEGACY_THEME_KEYS, 'cortexa_lang', 'agent.collapse'
  ];
  const PORT_NAME = 'cortexa-agent';
  const MAX_SESSIONS = 50;
  const MAX_MESSAGES = 80;
  const MAX_STORE_BYTES = 4_400_000;

  const DEFAULT_SYSTEM_PROMPT = [
    '你是 Cortexa，一个运行在 Chrome 侧边栏里的 AI 浏览器智能体。',
    '你可以直接查看并操控当前浏览器，帮用户完成各种日常与工程任务：总结网页、提取结构化数据、填写表单、点击按钮、切换与管理标签页、查看网络请求与控制台日志、截图分析、执行页面脚本等。',
    '工作原则：',
    '1. 先观察再行动：需要操作页面时，先用 browser_snapshot 或 page_text 了解页面结构与元素引用（ref），再执行点击、输入、选择、滚动等动作。',
    '2. 每步只做一个明确动作，根据返回的真实观察决定下一步，不要凭空编造页面内容。',
    '3. 涉及不可逆操作（如提交支付、删除数据、发布公开内容）前，先向用户确认。',
    '4. 回答简洁清晰，善用 Markdown 列表、表格与代码块呈现结果，不使用 Emoji 表情符号。'
  ].join('\n');

  const DEFAULT_PROVIDERS = {
    ollama: { label: 'Ollama (本地)', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:14b', models: ['qwen2.5:14b', 'deepseek-r1:14b', 'llama3.2'], local: true },
    lmstudio: { label: 'LM Studio (本地)', baseUrl: 'http://127.0.0.1:1234/v1', model: '', models: [], local: true },
    local: { label: 'vLLM / 本地兼容', baseUrl: 'http://127.0.0.1:8000/v1', model: '', models: [], local: true },
    openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', models: ['gpt-4o-mini', 'gpt-4o', 'o3-mini'] },
    grok: { label: 'Grok (xAI)', baseUrl: 'https://api.x.ai/v1', model: 'grok-3', models: ['grok-3', 'grok-3-mini'] },
    deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', models: ['deepseek-chat', 'deepseek-reasoner'] },
    kimi: { label: 'Kimi (Moonshot)', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-32k', models: ['moonshot-v1-32k', 'moonshot-v1-128k', 'kimi-k2-0711-preview'] },
    zhipu: { label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', models: ['glm-4-flash', 'glm-4-plus', 'glm-z1-flash'] },
    qwen: { label: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', models: ['qwen-plus', 'qwen-max', 'qwq-32b'] },
    custom: { label: '自定义接口', baseUrl: '', model: '', models: [] }
  };

  const DEFAULT_CONFIG = {
    enabled: true,
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
    temperature: 0.3,
    maxTokens: 4096,
    streaming: true,
    toolRounds: 40,
    roundsVersion: 3,
    autoContext: true,
    systemPrompt: '',
    backend: 'builtin',
    dshUrl: 'http://127.0.0.1:7356',
    dshToken: '',
    dshProvider: '',
    dshModel: '',
    approvalMode: 'review',
    confirmRisky: true
  };

  function providers() {
    return DEFAULT_PROVIDERS;
  }

  async function readConfig() {
    const keys = [CONFIG_KEY, ...LEGACY_CONFIG_KEYS];
    const data = await chrome.storage.local.get(keys);
    let stored = {};
    let legacyKey = '';
    for (const key of keys) {
      if (data && data[key] !== undefined && data[key] !== null) {
        stored = data[key];
        legacyKey = key;
        break;
      }
    }
    if (legacyKey && legacyKey !== CONFIG_KEY) {
      try {
        await chrome.storage.local.set({ [CONFIG_KEY]: stored });
        await chrome.storage.local.remove(legacyKey);
      } catch (_) { }
    }
    const config = {
      ...DEFAULT_CONFIG,
      ...stored
    };
    const map = providers();
    if (!config.baseUrl && map[config.provider]) config.baseUrl = map[config.provider].baseUrl;
    if (!config.model && map[config.provider]) config.model = map[config.provider].model;
    config.backend = config.backend === 'dsh' ? 'dsh' : 'builtin';
    config.dshUrl = String(config.dshUrl || '').trim().replace(/\/+$/, '') || DEFAULT_CONFIG.dshUrl;
    config.dshToken = typeof config.dshToken === 'string' ? config.dshToken : '';
    config.systemPrompt = typeof config.systemPrompt === 'string' ? config.systemPrompt : '';
    const rawMode = config.approvalMode;
    if (rawMode === 'review' || rawMode === 'auto' || rawMode === 'turbo') {
      config.approvalMode = rawMode;
      config.confirmRisky = rawMode !== 'turbo';
    } else {
      config.confirmRisky = config.confirmRisky !== false;
      config.approvalMode = config.confirmRisky ? 'review' : 'turbo';
    }
    return config;
  }

  function publicConfig(config) {
    const key = typeof config.apiKey === 'string' ? config.apiKey : '';
    const dshToken = typeof config.dshToken === 'string' ? config.dshToken : '';
    return {
      ...config,
      apiKey: '',
      hasKey: key.length > 0,
      keyHint: key.length > 8 ? `${key.slice(0, 3)}***${key.slice(-4)}` : key ? '***' : '',
      dshToken: '',
      hasDshToken: dshToken.length > 0,
      dshTokenHint: dshToken.length > 8 ? `${dshToken.slice(0, 4)}***${dshToken.slice(-4)}` : dshToken ? '***' : '',
      defaultSystemPrompt: DEFAULT_SYSTEM_PROMPT,
      providers: providers()
    };
  }

  async function writeConfig(patch) {
    const current = await readConfig();
    const next = { ...current };
    const allowed = Object.keys(DEFAULT_CONFIG);
    for (const [key, value] of Object.entries(patch || {})) {
      if (!allowed.includes(key)) continue;
      next[key] = value;
    }
    if (patch && patch.clearKey === true) next.apiKey = '';
    else if (patch && typeof patch.apiKey === 'string' && patch.apiKey === '') next.apiKey = current.apiKey;
    if (patch && patch.clearDshToken === true) next.dshToken = '';
    else if (patch && typeof patch.dshToken === 'string' && patch.dshToken === '') next.dshToken = current.dshToken;
    next.backend = next.backend === 'dsh' ? 'dsh' : 'builtin';
    next.dshUrl = String(next.dshUrl || '').trim().replace(/\/+$/, '') || DEFAULT_CONFIG.dshUrl;
    next.dshToken = String(next.dshToken || '').trim();
    next.dshProvider = String(next.dshProvider || '').trim();
    next.dshModel = String(next.dshModel || '').trim();
    next.baseUrl = String(next.baseUrl || '').trim().replace(/\/+$/, '');
    next.model = String(next.model || '').trim();
    const temp = Number(next.temperature);
    next.temperature = Number.isFinite(temp) ? Math.max(0, Math.min(2, temp)) : DEFAULT_CONFIG.temperature;
    next.maxTokens = Math.max(256, Math.min(32000, Number(next.maxTokens) || DEFAULT_CONFIG.maxTokens));
    next.toolRounds = Math.max(1, Math.min(200, Number(next.toolRounds) || 40));
    next.systemPrompt = typeof next.systemPrompt === 'string' ? next.systemPrompt : '';
    next.streaming = next.streaming !== false;
    next.enabled = next.enabled !== false;
    next.autoContext = next.autoContext !== false;
    if (patch && (patch.approvalMode === 'review' || patch.approvalMode === 'auto' || patch.approvalMode === 'turbo')) {
      next.approvalMode = patch.approvalMode;
      next.confirmRisky = patch.approvalMode !== 'turbo';
    } else if (patch && typeof patch.confirmRisky === 'boolean') {
      next.confirmRisky = patch.confirmRisky;
      next.approvalMode = patch.confirmRisky ? (current.approvalMode === 'auto' ? 'auto' : 'review') : 'turbo';
    } else {
      next.approvalMode = ['review', 'auto', 'turbo'].includes(next.approvalMode)
        ? next.approvalMode
        : (next.confirmRisky === false ? 'turbo' : 'review');
      next.confirmRisky = next.approvalMode !== 'turbo';
    }
    next.provider = providers()[next.provider] ? next.provider : 'custom';
    await chrome.storage.local.set({ [CONFIG_KEY]: next });
    return next;
  }

  async function resolveTab(tabId) {
    if (tabId !== undefined && tabId !== null) {
      try { return await chrome.tabs.get(Number(tabId)); } catch (_) {  }
    }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab || null;
  }

  function inspectable(url) {
    return typeof url === 'string' && /^https?:\/\//i.test(url);
  }

  async function buildContext(tabId) {
    const tab = await resolveTab(tabId);
    if (!tab) return { error: L('没有可用的标签页', 'No tab available') };
    const url = tab.url || '';
    const context = {
      tabId: tab.id,
      url,
      title: tab.title || '',
      host: (() => { try { return new URL(url).hostname; } catch (_) { return ''; } })(),
      inspectable: inspectable(url)
    };
    if (!context.inspectable) {
      context.note = '当前页面不是普通网页（chrome:// 等内部页面），无法直接读取页面 DOM。';
    }
    return context;
  }

  function fail(message) {
    return { error: message };
  }

  // 内部异常名：这类错误常常带着堆栈与本地路径，只给用户可读的提示，不外泄细节
  const INTERNAL_ERROR_NAMES = ['TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'AssertionError'];

  function errorCodeOf(error) {
    if (!error) return '';
    return String(error.code || error.name || '');
  }

  // 只清洗明显的本地路径，避免把桥接地址之类的正常 URL 一起抹掉
  function scrubLocalPaths(text) {
    return String(text || '')
      .replace(/(^|[\s'"(])((?:[A-Za-z]:\\|\/(?:Users|home|Applications|opt|var|tmp|private)\/)[^\s'"<>|)]+)/g, '$1[local path]');
  }

  function readableError(error) {
    const raw = (error && error.message) || String(error || '');
    const name = (error && error.name) || '';
    const code = errorCodeOf(error);
    if (INTERNAL_ERROR_NAMES.includes(name)) {
      const tag = code || name;
      return L(
        `内部错误，请重试${tag ? `（${tag}）` : ''}；若反复出现请重新加载扩展。`,
        `Internal error, please retry${tag ? ` (${tag})` : ''}; reload the extension if it keeps happening.`
      );
    }
    const detail = scrubLocalPaths(raw);
    // 通用 Error 没有信息量，不作为「错误码」拼到文案里
    const tag = code && code !== 'Error' ? code : '';
    if (/fetch|network|econn|enotfound|eai_again|etimedout|socket|timeout|dns/i.test(`${code} ${name} ${raw}`)) {
      const suffix = tag ? ` (${tag})` : '';
      return L(`网络请求失败${suffix}：${detail}`, `Network request failed${suffix}: ${detail}`);
    }
    return tag && detail && !detail.includes(tag) ? `${detail}（${tag}）` : detail;
  }

  async function currentTab(tabId) {
    const tab = await resolveTab(tabId);
    if (!tab || tab.id === undefined) throw new Error(L('没有可用的标签页', 'No tab available'));
    return tab;
  }

  function browserBlocked() {
    if (!self.CORTEXA_BROWSER) return L('浏览器控制模块未就绪，请重新加载扩展', 'Browser control module is not ready; reload the extension');
    return '';
  }

  async function withBrowser(fn) {
    const blockedReason = browserBlocked();
    if (blockedReason) return fail(blockedReason);
    try {
      return await fn();
    } catch (error) {
      return fail((error && error.message) || String(error));
    }
  }

  async function pageTab(tabId) {
    const tab = await resolveTab(tabId);
    if (!tab) return { error: L('没有可用的标签页', 'No tab available') };
    if (!inspectable(tab.url)) return { error: L('当前页面不支持脚本注入（内部页面）', 'Scripts cannot be injected into this page (browser-internal page)') };
    return { tab };
  }

  async function inPage(name, tabId, args) {
    const ready = await pageTab(tabId);
    if (ready.error) return ready;
    const func = self.CORTEXA_PAGEFN && self.CORTEXA_PAGEFN[name];
    if (typeof func !== 'function') return { error: L('页面侧函数未就绪，请重新加载扩展', 'Page helpers are not ready; reload the extension') };
    try {
      const [entry] = await chrome.scripting.executeScript({
        target: { tabId: ready.tab.id },
        world: 'ISOLATED',
        func,
        args: args || []
      });
      return entry && entry.result !== undefined ? entry.result : { error: L('页面没有返回数据', 'The page returned no data') };
    } catch (error) {
      return { error: L(`页面执行失败：${error.message}`, `Page script failed: ${error.message}`) };
    }
  }

  function isPrivateHost(hostname) {
    const host = String(hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
    if (!host) return false;
    if (host === 'localhost' || host.endsWith('.localhost') || host === '0.0.0.0' || host === '::' || host === '::1') return true;
    const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (v4) {
      const a = Number(v4[1]);
      const b = Number(v4[2]);
      return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
    }
    if (host.includes(':')) {
      if (/^::ffff:/.test(host)) return isPrivateHost(host.slice(7));
      return /^(fc|fd|fe8|fe9|fea|feb)/.test(host);
    }
    return false;
  }

  function navigationUrl(raw, options) {
    const text = String(raw || '').trim();
    if (!text) return '';
    if (options && options.allowBlank && text === 'about:blank') return text;
    let candidate = text;
    const hostPort = /^([\w.-]+|\[[0-9a-f:]+\]):\d+(\/|$)/i.test(text);
    if (hostPort || !/^[a-z][a-z0-9+.-]*:/i.test(text)) {
      const host = text.replace(/^\[([^\]]+)\].*$/, '$1').split(/[:/?#]/)[0];
      candidate = (isPrivateHost(host) ? 'http://' : 'https://') + text.replace(/^\/+/, '');
    }
    let parsed;
    try { parsed = new URL(candidate); } catch (_) { parsed = null; }
    if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
      throw new Error(L(
        `只允许打开 http(s) 地址，已拒绝：${text.slice(0, 80)}`,
        `Only http(s) URLs are allowed; rejected: ${text.slice(0, 80)}`
      ));
    }
    return parsed.href;
  }

  async function resolveProbeUrl(params) {
    let url = String((params && params.path) || '/');
    let tabOrigin = '';
    try {
      const tab = await resolveTab(params && params.tabId);
      if (tab && tab.url && inspectable(tab.url)) tabOrigin = new URL(tab.url).origin;
    } catch (_) { tabOrigin = ''; }
    if (!/^https?:\/\//i.test(url)) {
      if (!tabOrigin) {
        return { error: L('拿不到当前站点源站，请给完整 URL', 'Cannot determine the current site origin; pass a full URL') };
      }
      url = tabOrigin + (url.startsWith('/') ? url : '/' + url);
    }
    return { url, tabOrigin };
  }

  const TOOL_SPECS = [
    {
      name: 'page_context',
      description: '获取当前标签页的基本上下文：URL、标题、域名与是否可操作。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      run: async params => buildContext(params && params.tabId)
    },
    {
      name: 'dom_query',
      description: '用 CSS 选择器在页面里查询元素，返回数量、文本片段与指定属性。用于确认页面结构、表单、按钮、隐藏元素。',
      parameters: {
        type: 'object',
        properties: {
          selector: { type: 'string', description: 'CSS 选择器，例如 input[type=password]' },
          limit: { type: 'number', description: '最多返回多少个元素，默认 20' },
          attributes: { type: 'array', items: { type: 'string' }, description: '要读取的属性名，例如 ["href","name"]' }
        },
        required: ['selector'],
        additionalProperties: false
      },
      run: async params => {
        const selector = String((params && params.selector) || '').trim();
        if (!selector) return fail('selector 不能为空');
        const limit = Math.max(1, Math.min(100, Number(params.limit) || 20));
        const attributes = Array.isArray(params.attributes) ? params.attributes.slice(0, 8).map(String) : [];
        return await inPage('domQuery', params && params.tabId, [selector, limit, attributes]);
      }
    },
    {
      name: 'page_text',
      description: '读取页面可见文本（已剔除 script/style），用于理解页面业务与提示信息。maxChars 默认 4000，最大 20000。',
      parameters: {
        type: 'object',
        properties: { maxChars: { type: 'number', description: '最多返回多少字符' } },
        additionalProperties: false
      },
      run: async params => {
        const maxChars = Math.max(200, Math.min(20000, Number(params && params.maxChars) || 4000));
        return await inPage('pageText', params && params.tabId, [maxChars]);
      }
    },
    {
      name: 'page_storage',
      description: '读取页面的 localStorage / sessionStorage 条目（键名与长度；includeValues 为 true 时附带截断后的值），或读取 Cookie。用于分析登录态与本地缓存。',
      parameters: {
        type: 'object',
        properties: {
          storage: { type: 'string', enum: ['local', 'session', 'cookie'], description: '要读取的存储类型' },
          includeValues: { type: 'boolean', description: '是否返回值内容（默认 false，只返回键名和长度）' },
          limit: { type: 'number', description: '最多返回条数，默认 40' }
        },
        additionalProperties: false
      },
      run: async params => {
        const which = ['local', 'session', 'cookie'].includes(params && params.storage) ? params.storage : 'local';
        const includeValues = params && params.includeValues === true;
        const limit = Math.max(1, Math.min(200, Number(params.limit) || 40));
        const tab = await resolveTab(params && params.tabId);
        if (!tab) return fail('没有可用的标签页');
        if (which === 'cookie') {
          try {
            const cookies = await chrome.cookies.getAll({ url: tab.url });
            return {
              type: 'cookie',
              count: cookies.length,
              items: cookies.slice(0, limit).map(cookie => ({
                name: cookie.name,
                domain: cookie.domain,
                httpOnly: cookie.httpOnly,
                secure: cookie.secure,
                sameSite: cookie.sameSite,
                value: includeValues ? String(cookie.value || '').slice(0, 120) : undefined,
                length: String(cookie.value || '').length
              }))
            };
          } catch (error) { return fail('读取 Cookie 失败：' + error.message); }
        }
        return await inPage('pageStorage', tab.id, [which, includeValues, limit]);
      }
    },
    {
      name: 'collect_endpoints',
      description: '收集页面里出现的脚本地址、样式/资源链接和页面路径。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      run: async params => await inPage('collectEndpoints', params && params.tabId, [])
    },
    {
      name: 'browser_tabs',
      description: '管理浏览器标签页。action=list 列出所有标签页（含 tabId、标题、URL）；activate 切到某个标签页；open 新开一个；close 关掉；detach 断开调试器（页面顶部黄条会消失）。要操作别的标签页时先 list 拿 tabId，再在后续工具里传 tabId。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'activate', 'open', 'close', 'detach'] },
          targetTabId: { type: 'number', description: 'activate / close / detach 的目标标签页 id' },
          url: { type: 'string', description: 'open 时要打开的地址' },
          active: { type: 'boolean', description: 'open 时是否立即切过去，默认 true' }
        },
        required: ['action'],
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const action = params.action || 'list';
        if (action === 'open') {
          const url = params.url ? navigationUrl(params.url, { allowBlank: true }) : 'about:blank';
          return await self.CORTEXA_BROWSER.tabs(null, { action, url, active: params.active !== false });
        }
        if (action === 'list') {
          const tab = await resolveTab(params.tabId);
          return await self.CORTEXA_BROWSER.tabs(tab ? tab.id : null, { action });
        }
        return await self.CORTEXA_BROWSER.tabs(params.tabId, { action, targetTabId: params.targetTabId });
      })
    },
    {
      name: 'browser_navigate',
      description: '让页面跳转：action=goto 打开 url；back / forward 走历史；reload 刷新（hard=true 忽略缓存）。这是真正驱动浏览器导航，会触发完整的加载流程与 Cookie 变化。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['goto', 'back', 'forward', 'reload'], description: '默认 goto（给了 url 时）或 reload' },
          url: { type: 'string', description: 'goto 的目标地址，可省略协议' },
          hard: { type: 'boolean', description: 'reload 时忽略缓存' },
          settleMs: { type: 'number', description: '导航后等待多少毫秒再返回，默认 500' }
        },
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        const url = params.url ? navigationUrl(params.url) : '';
        return await self.CORTEXA_BROWSER.go(tab.id, {
          action: params.action, url, hard: params.hard === true, settleMs: params.settleMs
        });
      })
    },
    {
      name: 'browser_snapshot',
      description: '拍一份页面结构快照：返回当前页所有可交互元素（链接、按钮、输入框、下拉、可编辑区、带 role 的控件），每个带 ref（如 e3）、CSS selector、可见性和坐标。这是你在页面上操作的眼睛，点击/输入前先拍一次。比 dom_query 更适合"我要操作这个页面"。',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: '最多返回多少元素，默认 120，最大 300' }
        },
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.snapshot(tab.id, params.limit);
      })
    },
    {
      name: 'browser_click',
      description: '用真实鼠标事件点击页面元素（走 CDP Input，isTrusted=true，能触发站点里对真实交互的校验，也能过掉只认真实点击的按钮）。selector 或 ref 二选一，ref 来自 browser_snapshot。',
      parameters: {
        type: 'object',
        properties: {
          selector: { type: 'string', description: 'CSS 选择器' },
          ref: { type: 'string', description: 'browser_snapshot 返回的 ref，如 e3' },
          button: { type: 'string', enum: ['left', 'right'], description: '默认 left' },
          clickCount: { type: 'number', description: '2 表示双击' }
        },
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.click(tab.id, params.selector || params.ref, {
          button: params.button, clickCount: params.clickCount
        });
      })
    },
    {
      name: 'browser_type',
      description: '往输入框真实打字（CDP Input.insertText，会触发 input 事件，React/Vue 受控组件也能收到）。clear=true 先清空原值，submit=true 打完回车。',
      parameters: {
        type: 'object',
        properties: {
          selector: { type: 'string' },
          ref: { type: 'string' },
          text: { type: 'string', description: '要输入的内容' },
          clear: { type: 'boolean', description: '是否先清空' },
          submit: { type: 'boolean', description: '是否在输入后回车' }
        },
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        if (!params.selector && !params.ref) return fail('需要 selector 或 ref');
        return await self.CORTEXA_BROWSER.type(tab.id, params);
      })
    },
    {
      name: 'browser_key',
      description: '发送键盘事件，支持组合键（"Enter"、"Tab"、"Escape"、"Control+A"、"Meta+Enter"）。给 selector/ref 会先点一下再按键。',
      parameters: {
        type: 'object',
        properties: {
          key: { type: 'string', description: '键名或组合，例如 Enter / Tab / Control+A' },
          selector: { type: 'string' },
          ref: { type: 'string' }
        },
        required: ['key'],
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.key(tab.id, params);
      })
    },
    {
      name: 'browser_scroll',
      description: '滚动页面。to=bottom/top 滚到底或顶；deltaY 滚指定像素（负值向上）；给 selector/ref 则把该元素滚到视口中间（懒加载列表常用）。',
      parameters: {
        type: 'object',
        properties: {
          to: { type: 'string', enum: ['top', 'bottom'] },
          deltaY: { type: 'number', description: '滚动像素，默认 600' },
          x: { type: 'number' },
          y: { type: 'number' },
          selector: { type: 'string' },
          ref: { type: 'string' }
        },
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.scroll(tab.id, params);
      })
    },
    {
      name: 'browser_hover',
      description: '把鼠标移到元素上并悬停，用于触发 hover 才出现菜单/提示的场景。悬停后建议再 browser_snapshot 看新出现的元素。',
      parameters: {
        type: 'object',
        properties: { selector: { type: 'string' }, ref: { type: 'string' } },
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        if (!params.selector && !params.ref) return fail('需要 selector 或 ref');
        return await self.CORTEXA_BROWSER.hover(tab.id, params.selector || params.ref);
      })
    },
    {
      name: 'browser_select',
      description: '选择下拉框（select）的选项，value 可以给 option 的 value 或可见文本。会触发 input/change 事件。',
      parameters: {
        type: 'object',
        properties: {
          selector: { type: 'string' },
          ref: { type: 'string' },
          value: { type: 'string', description: 'option 的 value 或显示文本' }
        },
        required: ['value'],
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.select(tab.id, params);
      })
    },
    {
      name: 'browser_screenshot',
      description: '截图并直接显示在侧边栏对话里（用户能看到）。fullPage=true 截整页。注意：你自己读不到图片内容，别指望用截图代替 browser_snapshot 或 page_text。',
      parameters: {
        type: 'object',
        properties: { fullPage: { type: 'boolean', description: '是否截整页' } },
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.screenshot(tab.id, { fullPage: params.fullPage === true });
      })
    },
    {
      name: 'browser_network',
      description: '读取真实网络流量（CDP Network 域，比页面内 hook 更底层、不受页面改写影响）：method、URL、状态码、类型、耗时、大小、POST 体。keyword 过滤，includeBody=true 拉响应体（前 2000 字）。找接口、验越权、看回包都靠它。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '按 URL 或 method 过滤，例如 api 或 POST' },
          limit: { type: 'number', description: '最多返回多少条，默认 40' },
          includeBody: { type: 'boolean', description: '是否拉取响应体（会慢一些）' }
        },
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.network(tab.id, params);
      })
    },
    {
      name: 'browser_console',
      description: '读取页面的控制台输出与未捕获异常（CDP 捕获，包括页面自己 console.log 的内容和被 try/catch 之外抛出的错误）。level 可过滤 error/warning/log。排查页面为什么不动、JS 报什么错时用。',
      parameters: {
        type: 'object',
        properties: {
          level: { type: 'string', description: 'all / error / warning / log 等' },
          limit: { type: 'number', description: '最多返回多少条，默认 40' }
        },
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.console(tab.id, params);
      })
    },
    {
      name: 'browser_wait',
      description: '等页面到位再继续：selector 出现（或 text 出现）、state=hidden 等它消失、networkIdle=true 等网络安静下来、或干脆 ms 固定等待。默认超时 8 秒。点完按钮等异步渲染时必备。',
      parameters: {
        type: 'object',
        properties: {
          selector: { type: 'string' },
          text: { type: 'string', description: '等某段文字出现在页面上' },
          state: { type: 'string', enum: ['visible', 'hidden'], description: '期望的状态，默认 visible' },
          networkIdle: { type: 'boolean', description: '等网络安静' },
          idleMs: { type: 'number', description: '网络安静判定阈值，默认 600' },
          ms: { type: 'number', description: '固定等待毫秒数' },
          timeoutMs: { type: 'number', description: '超时，默认 8000，最大 30000' }
        },
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.waitFor(tab.id, params);
      })
    },
    {
      name: 'browser_eval',
      description: '在页面主世界（MAIN world）执行任意 JS 并拿回结果，不受页面 CSP 限制，能直接读写页面的全局变量、框架实例、加密函数。这是最深的一层控制：绕不过去的验证就在这儿解，比如直接调页面自己的加密函数生成签名。返回值必须可 JSON 序列化。',
      parameters: {
        type: 'object',
        properties: {
          expression: { type: 'string', description: '要执行的表达式或 IIFE，可用 return' },
          awaitPromise: { type: 'boolean', description: '结果是 Promise 时是否等它，默认 true' }
        },
        required: ['expression'],
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        const value = await self.CORTEXA_BROWSER.evaluate(tab.id, params.expression, {
          awaitPromise: params.awaitPromise !== false
        });
        let text;
        try { text = JSON.stringify(value); } catch (_) { text = String(value); }
        return {
          ok: true,
          type: value === null ? 'null' : typeof value,
          value: text && text.length > 6000 ? text.slice(0, 6000) + '…' : value
        };
      })
    },
    {
      name: 'browser_upload',
      description: '给文件输入框设置本地文件（CDP DOM.setFileInputFiles）。files 是绝对路径数组。用于测上传功能、绕不过去的文件校验场景。',
      parameters: {
        type: 'object',
        properties: {
          selector: { type: 'string' },
          ref: { type: 'string' },
          files: { type: 'array', items: { type: 'string' }, description: '本地文件的绝对路径' }
        },
        required: ['files'],
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.upload(tab.id, params);
      })
    },
    {
      name: 'browser_dialog',
      description: '处理 alert/confirm/prompt。默认策略是自动接受并记录；policy=dismiss 改成自动取消，policy=accept 恢复。resolve=true 立刻处理当前挂起的那个对话框。',
      parameters: {
        type: 'object',
        properties: {
          policy: { type: 'string', enum: ['accept', 'dismiss'] },
          resolve: { type: 'boolean', description: '立即处理当前挂起的对话框' },
          accept: { type: 'boolean' },
          promptText: { type: 'string', description: 'prompt 要填的内容' }
        },
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.dialog(tab.id, params);
      })
    },
    {
      name: 'browser_emulate',
      description: '改浏览器环境骗过页面：action=viewport 改视口与移动端标识（width/height/mobile）；ua 换 UA；geo 改地理位置；timezone 改时区；network 改网络（offline/latency/限速）；reset 全部还原。测响应式、绕设备限制、伪造来源都用它。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['viewport', 'ua', 'geo', 'timezone', 'network', 'reset'] },
          width: { type: 'number' },
          height: { type: 'number' },
          mobile: { type: 'boolean' },
          userAgent: { type: 'string' },
          latitude: { type: 'number' },
          longitude: { type: 'number' },
          timezoneId: { type: 'string' },
          offline: { type: 'boolean' },
          latency: { type: 'number' },
          downloadKbps: { type: 'number' },
          uploadKbps: { type: 'number' }
        },
        required: ['action'],
        additionalProperties: false
      },
      run: params => withBrowser(async () => {
        const tab = await currentTab(params.tabId);
        return await self.CORTEXA_BROWSER.emulation(tab.id, params);
      })
    },
    {
      name: 'probe_http',
      description: '从后台直接向目标发任意 HTTP 请求（等价 curl）：可自定义方法、路径、头、Body，携带浏览器 Cookie，无视页面 CSP 与同源限制。SQL 注入、命令注入、越权、未授权访问、爆破等服务器端问题全靠它验证。返回完整状态码、响应头、响应体（截断）。相对路径会自动拼到当前站点。',
      parameters: {
        type: 'object',
        properties: {
          method: { type: 'string', description: 'HTTP 方法，默认 GET' },
          path: { type: 'string', description: '路径或完整 URL；相对路径（如 /vulnerabilities/sqli/?id=1）自动拼接当前标签页的源站' },
          headers: { type: 'object', description: '额外请求头，如 {"Content-Type":"application/x-www-form-urlencoded"}' },
          cookies: { type: 'object', description: '要写入的 Cookie，如 {"security":"low"}，写入后随请求自动携带' },
          body: { type: 'string', description: '请求体（POST/PUT 用）' },
          timeoutMs: { type: 'number', description: '超时毫秒，默认 15000，最大 60000' }
        },
        additionalProperties: false
      },
      run: async (params, ctx) => {
        const resolved = await resolveProbeUrl(params);
        if (resolved.error) return { error: resolved.error };
        const url = resolved.url;
        const method = String(params.method || 'GET').toUpperCase();
        const controller = new AbortController();
        const outer = ctx && ctx.signal;
        const onOuterAbort = () => controller.abort();
        if (outer) {
          if (outer.aborted) controller.abort();
          else outer.addEventListener('abort', onOuterAbort, { once: true });
        }
        const timeout = Math.max(2000, Math.min(60000, Number(params.timeoutMs) || 15000));
        const timer = setTimeout(() => controller.abort(), timeout);
        const started = Date.now();
        try {
          if (params.cookies && typeof params.cookies === 'object') {
            const target = new URL(url);
            for (const [name, val] of Object.entries(params.cookies)) {
              await chrome.cookies.set({ url: target.origin, name: String(name), value: String(val), path: '/' });
            }
          }
          const headers = {};
          for (const [key, value] of Object.entries(params.headers && typeof params.headers === 'object' ? params.headers : {})) {
            if (!/^(cookie|host|content-length|origin|referer)$/i.test(key)) headers[key] = String(value);
          }
          const init = { method, headers, signal: controller.signal, credentials: 'include' };
          if (params.body !== undefined && method !== 'GET' && method !== 'HEAD') init.body = String(params.body);
          const response = await fetch(url, init);
          const text = await response.text();
          const respHeaders = [...response.headers.entries()].map(([key, value]) => `${key}: ${value}`).join('\n');
          return {
            ok: true,
            request: { method, url, headers: Object.keys(headers).length ? JSON.stringify(headers) : '', body: String(params.body || '') },
            status: response.status,
            statusText: response.statusText,
            responseHeaders: respHeaders,
            contentType: response.headers.get('content-type') || '',
            ms: Date.now() - started,
            body: text.length > 16000 ? text.slice(0, 16000) + `…[共 ${text.length} 字符]` : text
          };
        } catch (error) {
          if (outer && outer.aborted) throw abortError();
          return { error: L(`${method} ${url} 失败：${error.message}`, `${method} ${url} failed: ${error.message}`), ms: Date.now() - started };
        } finally {
          clearTimeout(timer);
          if (outer) outer.removeEventListener('abort', onOuterAbort);
        }
      }
    }
  ];

  const TAB_ID_PARAM = { type: 'number', description: '目标标签页 id（来自 browser_tabs list），省略则使用当前标签页' };
  for (const spec of TOOL_SPECS) {
    const schema = spec.parameters;
    if (!schema || schema.type !== 'object') continue;
    if (!schema.properties) schema.properties = {};
    if (!schema.properties.tabId) schema.properties.tabId = { ...TAB_ID_PARAM };
  }

  const TOOL_MAP = new Map(TOOL_SPECS.map(spec => [spec.name, spec]));

  // MCP 工具注解：Codex 等客户端要求四个提示字段齐全，缺一个就会拒绝所有工具调用
  const TOOL_ANNOTATIONS = {
    page_context: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    dom_query: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    page_text: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    page_storage: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    collect_endpoints: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    browser_snapshot: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    browser_network: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    browser_console: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    browser_wait: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    browser_screenshot: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    browser_tabs: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    browser_navigate: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    browser_click: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    browser_type: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    browser_key: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    browser_scroll: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    browser_hover: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    browser_select: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    browser_upload: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    browser_dialog: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    browser_emulate: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    browser_eval: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    probe_http: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  };
  const DEFAULT_ANNOTATIONS = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };

  function toolSchema() {
    return TOOL_SPECS.map(spec => ({
      type: 'function',
      function: { name: spec.name, description: spec.description, parameters: spec.parameters }
    }));
  }

  function toolList() {
    return TOOL_SPECS.map(spec => ({
      name: spec.name,
      description: spec.description.split('。')[0] + '。',
      parameters: spec.parameters
    }));
  }

  function toolDefinitions() {
    return TOOL_SPECS.map(spec => ({
      name: spec.name,
      description: spec.description,
      parameters: JSON.parse(JSON.stringify(spec.parameters)),
      annotations: { ...(TOOL_ANNOTATIONS[spec.name] || DEFAULT_ANNOTATIONS) }
    }));
  }

  const TOOL_CURSOR_LABELS = {
    dom_query: () => ({ action: 'scan', label: L('正在查询 DOM', 'Querying DOM') }),
    page_text: () => ({ action: 'scan', label: L('正在读取页面内容', 'Reading page') }),
    collect_endpoints: () => ({ action: 'scan', label: L('正在扫描页面资源', 'Scanning page') }),
    browser_eval: () => ({ action: 'scan', label: L('正在执行页面脚本', 'Running script') }),
    browser_wait: () => ({ action: 'label', label: L('正在等待页面', 'Waiting') }),
    browser_network: () => ({ action: 'label', label: L('正在查看网络请求', 'Reading network') }),
    browser_console: () => ({ action: 'label', label: L('正在查看控制台', 'Reading console') })
  };

  async function hintToolCursor(name, params) {
    const factory = TOOL_CURSOR_LABELS[name];
    const browser = self.CORTEXA_BROWSER;
    if (!factory || !browser || typeof browser.cursor !== 'function') return;
    try {
      const tab = await resolveTab(params && params.tabId);
      if (!tab || !inspectable(tab.url)) return;
      await browser.cursor(tab.id, factory(params));
    } catch (_) { }
  }

  async function runTool(name, args, tabId, ctx) {
    const spec = TOOL_MAP.get(name);
    if (!spec) return { error: L(`未知工具：${name}`, `Unknown tool: ${name}`) };
    const params = normalizeParams(args, tabId);
    const signal = ctx && ctx.signal;
    await hintToolCursor(name, params);
    try {
      const result = await raceAbort(spec.run(params, { signal }), signal);
      return result === undefined ? { ok: true } : result;
    } catch (error) {
      if (error && error.name === 'AbortError') throw error;
      return { error: (error && error.message) || String(error) };
    }
  }

  function normalizeParams(args, tabId) {
    const params = args && typeof args === 'object' ? { ...args } : {};
    if (params.tabId !== undefined) {
      const numeric = Number(params.tabId);
      if (Number.isFinite(numeric)) params.tabId = numeric;
      else delete params.tabId;
    }
    if (params.tabId === undefined) params.tabId = tabId;
    return params;
  }

  async function assessRisk(name, args, tabId, mode = 'review') {
    if (mode === 'turbo') return null;
    const autoMode = mode === 'auto';
    const params = normalizeParams(args, tabId);
    switch (name) {
      case 'browser_eval':
        if (autoMode) return null;
        return { reason: L('在页面主世界执行任意 JavaScript', 'Run arbitrary JavaScript in the page') };
      case 'browser_upload': {
        const files = Array.isArray(params.files) ? params.files.map(String).join(', ').slice(0, 300) : '';
        return { reason: L(`把本地文件上传到页面：${files}`, `Upload local files to the page: ${files}`) };
      }
      case 'browser_tabs':
        if (!autoMode && params.action === 'close') {
          return { reason: L(`关闭标签页 ${params.targetTabId}`, `Close tab ${params.targetTabId}`) };
        }
        return null;
      case 'page_storage':
        if (params.storage === 'cookie' && params.includeValues === true) {
          return { reason: L('读取 Cookie 的值（可能包含登录凭据）', 'Read cookie values (may include login credentials)') };
        }
        return null;
      case 'probe_http': {
        const method = String(params.method || 'GET').toUpperCase();
        const reasons = [];
        let resolved = null;
        try { resolved = await resolveProbeUrl(params); } catch (_) { resolved = null; }
        let target = null;
        try { target = resolved && resolved.url ? new URL(resolved.url) : null; } catch (_) { target = null; }
        if (!autoMode && method !== 'GET' && method !== 'HEAD') reasons.push(L(`使用 ${method} 方法`, `uses ${method}`));
        if (!target) {
          if (!autoMode) reasons.push(L('目标地址无法解析', 'target URL could not be resolved'));
        } else {
          if (!autoMode && (!resolved.tabOrigin || target.origin !== resolved.tabOrigin)) reasons.push(L(`跨源访问 ${target.origin}`, `cross-origin request to ${target.origin}`));
          if (isPrivateHost(target.hostname)) reasons.push(L(`访问本机或内网地址 ${target.hostname}`, `targets a loopback/private host ${target.hostname}`));
        }
        if (params.cookies && typeof params.cookies === 'object' && Object.keys(params.cookies).length) {
          reasons.push(L('写入 Cookie', 'writes cookies'));
        }
        if (!reasons.length) return null;
        const where = target ? `${method} ${target.href.slice(0, 160)}` : method;
        return { reason: L(`发送 HTTP 请求 ${where}：${reasons.join('；')}`, `HTTP request ${where}: ${reasons.join('; ')}`) };
      }
      default:
        return null;
    }
  }

  function deniedResult() {
    return { ok: false, denied: true, error: L('用户拒绝了此操作', 'User denied this action') };
  }

  // Runs a tool with the risky-action confirmation gate.
  // ctx: { signal, confirm({ tool, args, reason }) => Promise<boolean>, confirmRisky }
  async function executeTool(name, args, tabId, ctx) {
    const options = ctx || {};
    const signal = options.signal;
    if (signal && signal.aborted) throw abortError();
    let approvalMode = options.approvalMode;
    if (!approvalMode) {
      if (options.confirmRisky === false) {
        approvalMode = 'turbo';
      } else {
        try {
          const cfg = await readConfig();
          approvalMode = options.confirmRisky === true && cfg.approvalMode === 'turbo' ? 'review' : cfg.approvalMode;
        } catch (_) {
          approvalMode = 'review';
        }
      }
    }
    if (approvalMode !== 'turbo' && TOOL_MAP.has(name)) {
      const risk = await assessRisk(name, args, tabId, approvalMode);
      if (risk && risk.reason) {
        if (typeof options.confirm !== 'function') {
          return { ok: false, denied: true, error: L('高风险操作需要用户确认，但侧边栏未连接', 'This risky action needs user confirmation, but the side panel is not connected') };
        }
        const allow = await raceAbort(options.confirm({ tool: name, args: args && typeof args === 'object' ? args : {}, reason: risk.reason }), signal);
        if (signal && signal.aborted) throw abortError();
        if (allow !== true) return deniedResult();
      }
    }
    const result = await runTool(name, args, tabId, { signal });
    if (signal && signal.aborted) throw abortError();
    return result;
  }

  function systemPrompt(config, context, budget) {
    const custom = config && typeof config.systemPrompt === 'string' ? config.systemPrompt.trim() : '';
    const base = custom || DEFAULT_SYSTEM_PROMPT;
    const lines = [base];
    if (context) {
      lines.push('', '【当前标签页】', `标题：${context.title || '(无标题)'}`, `URL：${context.url || '(未知)'}`);
      if (context.note) lines.push(context.note);
    }
    if (budget) {
      const total = Math.max(1, budget.total);
      const used = Math.max(0, Math.min(total, budget.used));
      const index = Math.min(used + 1, total);
      const left = Math.max(0, total - used);
      lines.push('', `【步数预算】当前第 ${index} / ${total} 步，本步之后还剩 ${Math.max(0, left - 1)} 次工具调用。`);
      lines.push('每步只执行一个明确的工具调用，等待结果返回后再决定下一步。');
      if (left <= 1) lines.push('这是最后一步：拿到数据后请直接向用户汇总结果。');
    }
    return lines.join('\n');
  }

  function historyMessages(history) {
    const out = [];
    for (const item of history) {
      if (!item || !item.role) continue;
      if (item.role === 'user') {
        if (item.content) out.push({ role: 'user', content: String(item.content) });
        continue;
      }
      if (item.role !== 'assistant') continue;
      const text = item.content ? String(item.content) : '';
      const tools = Array.isArray(item.tools) ? item.tools.filter(tool => tool && tool.name) : [];
      if (!tools.length) {
        if (text) out.push({ role: 'assistant', content: text });
        continue;
      }
      const toolLines = tools.map(tool => {
        const preview = typeof tool.preview === 'string' && tool.preview ? tool.preview.slice(0, 600) : '';
        const status = tool.ok === false ? '失败' : '成功';
        return `[工具 ${tool.name} (${status})${preview ? ': ' + preview : ''}]`;
      }).join('\n');
      const combined = [toolLines, text].filter(Boolean).join('\n\n').slice(0, 8000);
      if (combined) out.push({ role: 'assistant', content: combined });
    }
    const limit = 40;
    if (out.length <= limit) return out;
    let start = out.length - limit;
    while (start < out.length && out[start] && out[start].role === 'tool') start += 1;
    return start >= out.length ? out.slice(-1) : out.slice(start);
  }

  function sanitizeMessages(messages) {
    const start = messages[0] && messages[0].role === 'system' ? 1 : 0;
    const pending = [];
    const drop = [];
    for (let index = start; index < messages.length; index++) {
      const item = messages[index];
      if (!item) { drop.push(index); continue; }
      if (item.role === 'assistant') {
        const calls = Array.isArray(item.tool_calls)
          ? item.tool_calls.filter(call => call && call.function && call.function.name)
          : [];
        if (!calls.length) {
          if (item.tool_calls) delete item.tool_calls;
          pending.length = 0;
          continue;
        }
        item.tool_calls = calls;
        pending.length = 0;
        for (const call of calls) if (call.id) pending.push(String(call.id));
        continue;
      }
      if (item.role === 'tool') {
        const id = String(item.tool_call_id || '');
        const slot = id ? pending.indexOf(id) : -1;
        if (slot >= 0) { pending.splice(slot, 1); continue; }
        messages[index] = { role: 'user', content: `[工具观察] ${String(item.content || '').slice(0, 8000)}` };
      }
    }
    for (let index = drop.length - 1; index >= 0; index--) messages.splice(drop[index], 1);
    for (const id of pending) {
      messages.push({ role: 'tool', tool_call_id: id, content: '{"note":"该动作没有留下观察结果，请直接继续"}' });
    }
    return messages;
  }

  function repairToolHistory(messages) {
    for (let index = messages.length - 1; index >= 0; index--) {
      const item = messages[index];
      if (!item || item.role !== 'tool') continue;
      messages.splice(index, 1);
    }
    for (let index = messages.length - 1; index >= 0; index--) {
      const item = messages[index];
      if (!item || item.role !== 'assistant' || !item.tool_calls) continue;
      delete item.tool_calls;
      if (!item.content) messages.splice(index, 1);
    }
    for (let index = messages.length - 2; index >= 1; index--) {
      const item = messages[index];
      const previous = messages[index - 1];
      if (item && item.role === 'assistant' && previous && previous.role === 'assistant') {
        const merged = `${previous.content || ''}\n${item.content || ''}`.trim();
        previous.content = merged || '（继续）';
        messages.splice(index, 1);
      }
    }
    return messages;
  }

  function endpoint(config) {
    const base = String(config.baseUrl || '').replace(/\/+$/, '');
    if (!base) throw new Error(L('尚未配置模型接口地址', 'Model API base URL is not configured'));
    return `${base}/chat/completions`;
  }

  function normalizeError(status, text) {
    let detail = '';
    try {
      const parsed = JSON.parse(text);
      detail = parsed.error && (parsed.error.message || parsed.error.type) ? String(parsed.error.message || parsed.error.type) : '';
    } catch (_) { detail = String(text || '').slice(0, 300); }
    const tail = detail ? ' · ' + detail : '';
    if (status === 401) return L(`鉴权失败（401）：API Key 无效或没有该模型权限${tail}`, `Authentication failed (401): invalid API key or no access to this model${tail}`);
    if (status === 403) return L(`无权限（403）${tail}`, `Forbidden (403)${tail}`);
    if (status === 404) return L(`接口不存在（404）：请检查 Base URL 是否包含 /v1${tail}`, `Endpoint not found (404): check whether the base URL includes /v1${tail}`);
    if (status === 429) return L(`触发限流（429）：请稍后重试${tail}`, `Rate limited (429): try again later${tail}`);
    return L(`模型返回 ${status}${detail ? '：' + detail : ''}`, `Model API returned ${status}${detail ? ': ' + detail : ''}`);
  }

  function mergeToolCall(store, delta) {
    const index = Number.isInteger(delta.index) ? delta.index : store.length;
    if (!store[index]) store[index] = { id: '', type: 'function', function: { name: '', arguments: '' } };
    const target = store[index];
    if (delta.id) target.id = delta.id;
    if (delta.function) {
      if (delta.function.name) target.function.name += delta.function.name;
      if (delta.function.arguments) target.function.arguments += delta.function.arguments;
    }
    return store;
  }

  const REASONING_KEYS = ['reasoning_content', 'reasoning', 'thinking', 'thinking_content', 'reasoning_text'];

  function pickReasoning(source) {
    if (!source || typeof source !== 'object') return '';
    for (const key of REASONING_KEYS) {
      const value = source[key];
      if (typeof value === 'string' && value) return value;
      if (value && typeof value === 'object') {
        if (typeof value.text === 'string' && value.text) return value.text;
        if (typeof value.content === 'string' && value.content) return value.content;
      }
    }
    return '';
  }

  async function requestOnce(config, messages, options) {
    const opts = options || {};
    const controller = new AbortController();
    const outer = opts.signal;
    const onOuterAbort = () => controller.abort();
    if (outer) {
      if (outer.aborted) controller.abort();
      else outer.addEventListener('abort', onOuterAbort, { once: true });
    }
    try {
      const reply = await performRequest(config, messages, opts, controller.signal);
      const hasCalls = Array.isArray(reply.toolCalls) && reply.toolCalls.length > 0;
      if (!reply.content && !reply.reasoning && !hasCalls) {
        throw new Error(L('模型返回了空响应', 'Model returned an empty response'));
      }
      return reply;
    } finally {
      if (outer) outer.removeEventListener('abort', onOuterAbort);
    }
  }

  async function performRequest(config, messages, options, signal) {
    const body = {
      model: config.model,
      messages,
      temperature: config.temperature,
      max_tokens: config.maxTokens,
      stream: Boolean(options && options.stream)
    };
    const tools = options && options.noTools ? [] : toolSchema();
    if (tools.length) {
      body.tools = tools;
      body.tool_choice = 'auto';
    }
    const headers = { 'Content-Type': 'application/json' };
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

    let response;
    try {
      response = await fetch(endpoint(config), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal
      });
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw new Error(L(`无法连接模型接口（${config.baseUrl}）：${error.message}`, `Cannot reach the model API (${config.baseUrl}): ${error.message}`));
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      const error = new Error(normalizeError(response.status, text));
      error.status = response.status;
      if (response.status === 400 && (
        (/tool/i.test(text) && /tool_calls|role\s*['"]?tool|tool_call_id/i.test(text)) ||
        /reasoning_content/i.test(text)
      )) {
        error.repairable = true;
      }
      throw error;
    }
    if (!body.stream) {
      let data;
      try {
        data = await response.json();
      } catch (error) {
        if (error && error.name === 'AbortError') throw error;
        throw new Error(L(
          `模型接口返回的不是合法 JSON（${error.message}）：请检查 Base URL 是否指向 OpenAI 兼容接口`,
          `The model API did not return valid JSON (${error.message}); check that the base URL points to an OpenAI-compatible endpoint`
        ));
      }
      if (data && data.error && !data.choices) throw new Error(streamErrorMessage(data.error));
      const choice = (data && data.choices && data.choices[0]) || {};
      const message = choice.message || {};
      return {
        content: message.content || '',
        reasoning: pickReasoning(message),
        toolCalls: message.tool_calls || [],
        usage: (data && data.usage) || null,
        finishReason: choice.finish_reason || ''
      };
    }
    return await readStream(response, options.onDelta, options.onReasoning);
  }

  function streamErrorMessage(error) {
    const detail = typeof error === 'string'
      ? error
      : (error && (error.message || error.type || error.code)) || JSON.stringify(error);
    return L(`模型接口返回错误：${detail}`, `Model API error: ${detail}`);
  }

  async function readStream(response, onDelta, onReasoning) {
    if (!response.body) throw new Error(L('模型接口没有返回数据流', 'The model API returned no stream body'));
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    let reasoning = '';
    let usage = null;
    let finishReason = '';
    const toolCalls = [];
    const handleLine = line => {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith('data:')) return;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      let chunk;
      try { chunk = JSON.parse(payload); } catch (_) { return; }
      if (!chunk || typeof chunk !== 'object') return;
      if (chunk.error) throw new Error(streamErrorMessage(chunk.error));
      if (chunk.usage) usage = chunk.usage;
      const choice = (chunk.choices && chunk.choices[0]) || null;
      if (!choice) return;
      if (choice.finish_reason) finishReason = String(choice.finish_reason);
      const delta = choice.delta || {};
      const think = pickReasoning(delta);
      if (think) {
        reasoning += think;
        if (onReasoning) onReasoning(think);
      }
      if (typeof delta.content === 'string' && delta.content) {
        content += delta.content;
        if (onDelta) onDelta(delta.content);
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const call of delta.tool_calls) mergeToolCall(toolCalls, call);
      }
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) handleLine(line);
    }
    buffer += decoder.decode();
    for (const line of buffer.split('\n')) handleLine(line);
    return { content, reasoning, toolCalls: toolCalls.filter(Boolean), usage, finishReason };
  }


  function trimHistory(messages) {
    const toolIndexes = [];
    for (let index = 0; index < messages.length; index++) {
      if (messages[index] && messages[index].role === 'tool') toolIndexes.push(index);
    }
    const keep = 6;
    for (let cursor = 0; cursor < toolIndexes.length - keep; cursor++) {
      const item = messages[toolIndexes[cursor]];
      const text = String(item.content || '');
      if (text.length <= 1200) continue;
      messages[toolIndexes[cursor]] = {
        ...item,
        content: text.slice(0, 1200) + '\n…（早期观察已截断，需要细节就重新调用对应工具）'
      };
    }
  }

  async function converse(options) {
    const config = await readConfig();
    if (!config.enabled) throw new Error(L('智能体已停用，请到设置里开启', 'The agent is disabled; enable it in Settings'));
    if (!config.model) throw new Error(L('尚未配置模型名称', 'Model name is not configured'));
    if (!config.baseUrl) throw new Error(L('尚未配置模型接口地址', 'Model API base URL is not configured'));

    const tab = await resolveTab(options.tabId);
    const tabId = tab ? tab.id : null;
    let context = null;
    if (config.autoContext && tabId) {
      try { context = await buildContext(tabId); } catch (_) { context = null; }
    }

    const history = Array.isArray(options.messages) ? options.messages : [];
    const steps = Math.max(1, Math.min(200, Number(options.steps) || Number(config.toolRounds) || 40));
    const messages = [{ role: 'system', content: systemPrompt(config, context, { used: 0, total: steps }) }];
    for (const item of historyMessages(history)) messages.push(item);

    const emit = options.emit || (() => {});
    const signal = options.signal;
    const toolContext = {
      signal,
      confirm: options.confirm,
      confirmRisky: options.confirmRisky !== undefined ? options.confirmRisky : config.confirmRisky,
      approvalMode: options.approvalMode || config.approvalMode
    };
    let answer = '';
    let usage = null;
    let lastSignature = '';
    let repeats = 0;
    let used = 0;
    let drained = false;
    let stuck = false;
    let repaired = false;

    for (let step = 0; step <= steps; step++) {
      if (signal && signal.aborted) throw abortError();
      const allowTools = step < steps;
      messages[0] = { role: 'system', content: systemPrompt(config, context, { used, total: steps }) };
      emit({ type: 'step', index: Math.min(used + 1, steps), total: steps, used });
      trimHistory(messages);
      const callOptions = {
        stream: config.streaming,
        signal,
        noTools: !allowTools,
        onDelta: chunk => emit({ type: 'delta', text: chunk }),
        onReasoning: chunk => emit({ type: 'reasoning', text: chunk, step: Math.min(used + 1, steps) })
      };
      let reply;
      sanitizeMessages(messages);
      try {
        reply = await requestOnce(config, messages, callOptions);
      } catch (error) {
        if (!error || !error.repairable || repaired) throw error;
        repaired = true;
        repairToolHistory(messages);
        emit({ type: 'delta', text: L('\n\n> 历史里的工具回话被模型接口判定不合法，已自动转成文本重发。\n', '\n\n> The model API rejected the tool-call history; it was converted to plain text and resent.\n') });
        reply = await requestOnce(config, messages, callOptions);
      }
      usage = reply.usage || usage;
      const calls = (reply.toolCalls || []).filter(call => call && call.function && call.function.name);

      if (!config.streaming && reply.reasoning) emit({ type: 'reasoning', text: reply.reasoning, step: Math.min(used + 1, steps) });
      if (reply.content) {
        answer += reply.content;
        if (!config.streaming) emit({ type: 'delta', text: reply.content });
      }
      if (reply.finishReason === 'length' && !calls.length) {
        const note = L('\n\n> 输出达到最大 Token 数而被截断，可以在设置里调大「最大输出」后重试。\n', '\n\n> The output was cut off at the max token limit; raise "Max tokens" in Settings and retry.\n');
        answer += note;
        emit({ type: 'delta', text: note });
      }

      if (!calls.length) {
        if (!allowTools) drained = true;
        break;
      }
      if (!allowTools) {
        drained = true;
        emit({ type: 'delta', text: L('\n\n> 步数已用完，收口轮的工具调用被忽略，下面是基于已有证据的结论。\n', '\n\n> Step budget exhausted; tool calls in the final round were ignored. Conclusion based on the evidence so far:\n') });
        break;
      }

      const action = calls[0];
      const ignored = calls.slice(1).map(call => call.function.name).filter(Boolean);
      used += 1;

      const assistantMsg = {
        role: 'assistant',
        content: reply.content || '',
        tool_calls: [{
          id: action.id || `call_${Math.random().toString(36).slice(2, 9)}`,
          type: 'function',
          function: { name: action.function.name, arguments: action.function.arguments || '{}' }
        }]
      };
      if (reply.reasoning) assistantMsg.reasoning_content = reply.reasoning;
      messages.push(assistantMsg);

      const call = messages[messages.length - 1].tool_calls[0];
      let args = {};
      let parseError = '';
      try { args = call.function.arguments ? JSON.parse(call.function.arguments) : {}; }
      catch (err) { parseError = (err && err.message) || 'JSON 解析失败'; }
      emit({ type: 'tool', id: call.id, name: call.function.name, args, step: used });
      const signature = call.function.name + '|' + (call.function.arguments || '');
      if (signature === lastSignature) repeats += 1;
      else { lastSignature = signature; repeats = 0; }
      if (repeats >= 5) {
        emit({
          type: 'delta',
          text: L(
            `\n\n> 连续 6 次同工具同参数（${call.function.name}）都被拦下了，这一轮自动停在 ${used} 步。换方向、换参数，或者先给结论再继续。\n`,
            `\n\n> The same tool with the same arguments (${call.function.name}) was blocked 6 times in a row; stopped at step ${used}. Try a different approach or arguments, or conclude first.\n`
          )
        });
        stuck = true;
        break;
      }
      const result = parseError
        ? { error: `工具参数不是合法 JSON（${parseError}），请重新输出合法的 JSON 对象参数。` }
        : repeats >= 2
          ? { error: '重复调用被拦截：与前两次同工具同参数。换工具、换参数，或直接给结论。' }
          : await raceAbort(executeTool(call.function.name, args, tabId, toolContext), signal);
      if (signal && signal.aborted) throw abortError();
      const text = JSON.stringify(result);
      emit({
        type: 'tool_result',
        id: call.id,
        name: call.function.name,
        ok: !result || !result.error,
        preview: text.length > 400 ? text.slice(0, 400) + '…' : text,
        step: used
      });
      const note = ignored.length ? `（本轮其余 ${ignored.length} 个调用已作废：${ignored.join('、')}。一步只做一个动作。）` : '';
      messages.push({ role: 'tool', tool_call_id: call.id, content: (text.slice(0, 24000) + note) });
    }

    return {
      answer,
      usage,
      steps: used,
      budget: steps,
      exhausted: drained,
      stuck,
      context: context ? { url: context.url, title: context.title } : null
    };
  }

  async function testConnection(patch) {
    let base = await readConfig();
    if (patch && patch.profileId) {
      const { profiles } = await readProfiles();
      const found = profiles.find(p => p.id === patch.profileId);
      if (found) base = { ...base, ...found };
    }
    const config = patch ? { ...base, ...patch } : base;
    const normalizeUrl = value => String(value || '').trim().replace(/\/+$/, '');
    const sameBase = !patch || !patch.baseUrl || normalizeUrl(patch.baseUrl) === normalizeUrl(base.baseUrl);
    const typedKey = patch && typeof patch.apiKey === 'string' ? patch.apiKey.trim() : '';
    if (patch) config.apiKey = typedKey || (sameBase ? base.apiKey : '');
    if (!config.baseUrl) return { ok: false, error: L('请先填写接口地址', 'Enter the API base URL first') };
    if (!config.model) return { ok: false, error: L('请先填写模型名称', 'Enter the model name first') };
    try {
      const reply = await requestOnce({ ...config, streaming: false }, [
        { role: 'system', content: 'You are a connectivity test assistant. Reply only with "pong".' },
        { role: 'user', content: 'ping' }
      ], { stream: false, noTools: true });
      return { ok: true, model: config.model, sample: String(reply.content || '').slice(0, 80) || L('(空响应)', '(empty response)') };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  function isLocalUrl(url) {
    try {
      const host = new URL(url).hostname;
      return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0';
    } catch (_) { return false; }
  }

  function normalizeModels(raw, primary) {
    const out = [];
    const push = value => {
      const text = String(value || '').trim();
      if (text && !out.includes(text)) out.push(text);
    };
    if (Array.isArray(raw)) {
      for (const item of raw) push(item);
    } else if (typeof raw === 'string') {
      for (const part of raw.split(/[\n,]+/)) push(part);
    }
    push(primary);
    return out.slice(0, 50);
  }

  function maskProfile(profile) {
    const key = typeof profile.apiKey === 'string' ? profile.apiKey : '';
    const models = normalizeModels(profile.models, profile.model);
    const activeModel = (profile.model && models.includes(profile.model)) ? profile.model : (models[0] || '');
    return {
      id: profile.id,
      name: profile.name || activeModel || '未命名模型',
      provider: profile.provider || 'custom',
      baseUrl: profile.baseUrl || '',
      model: activeModel,
      models,
      temperature: profile.temperature ?? 0.3,
      maxTokens: profile.maxTokens || 4096,
      local: isLocalUrl(profile.baseUrl || ''),
      hasKey: key.length > 0,
      keyHint: key.length > 8 ? `${key.slice(0, 3)}***${key.slice(-4)}` : key ? '***' : ''
    };
  }

  async function readProfiles() {
    const data = await chrome.storage.local.get([PROFILES_KEY, LEGACY_PROFILES_KEY, ACTIVE_PROFILE_KEY]);
    let list = Array.isArray(data && data[PROFILES_KEY]) ? data[PROFILES_KEY] : null;
    if (!list && Array.isArray(data && data[LEGACY_PROFILES_KEY]) && data[LEGACY_PROFILES_KEY].length) {
      list = data[LEGACY_PROFILES_KEY];
      await chrome.storage.local.set({ [PROFILES_KEY]: list });
    }
    if (!list) {
      const current = await readConfig();
      if (current.baseUrl && current.model) {
        const seed = {
          id: 'p_default',
          name: `${(DEFAULT_PROVIDERS[current.provider] && DEFAULT_PROVIDERS[current.provider].label) || current.provider} · ${current.model}`,
          provider: current.provider || 'custom',
          baseUrl: current.baseUrl,
          apiKey: current.apiKey || '',
          model: current.model,
          temperature: current.temperature ?? 0.3,
          maxTokens: current.maxTokens || 4096
        };
        list = [seed];
        await chrome.storage.local.set({ [PROFILES_KEY]: list, [ACTIVE_PROFILE_KEY]: seed.id });
        return { profiles: list, activeId: seed.id };
      }
      list = [];
    }
    const activeId = (data && data[ACTIVE_PROFILE_KEY]) || (list[0] ? list[0].id : '');
    return { profiles: list, activeId };
  }

  async function saveProfile(input) {
    const { profiles, activeId } = await readProfiles();
    const id = input && input.id ? String(input.id) : `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const existing = profiles.find(item => item.id === id);
    const baseUrl = String((input && input.baseUrl) || '').trim().replace(/\/+$/, '');
    const rawPrimary = String((input && input.model) || '').trim();
    const models = normalizeModels(input && input.models, rawPrimary);
    const model = (rawPrimary && models.includes(rawPrimary)) ? rawPrimary : (models[0] || '');
    if (!baseUrl) return { ok: false, error: L('请填写接口地址 (Base URL)', 'Enter the API base URL') };
    if (!model) return { ok: false, error: L('请至少添加一个模型名称', 'Add at least one model name') };
    let apiKey = existing ? (existing.apiKey || '') : '';
    if (input && input.clearKey === true) apiKey = '';
    else if (input && typeof input.apiKey === 'string' && input.apiKey.trim()) apiKey = input.apiKey.trim();
    const provider = DEFAULT_PROVIDERS[input && input.provider] ? input.provider : 'custom';
    const temp = Number(input && input.temperature);
    const record = {
      id,
      name: String((input && input.name) || '').trim() || model,
      provider,
      baseUrl,
      apiKey,
      model,
      models,
      temperature: Number.isFinite(temp) ? Math.max(0, Math.min(2, temp)) : 0.3,
      maxTokens: Math.max(256, Math.min(32000, Number(input && input.maxTokens) || 4096))
    };
    const nextList = existing
      ? profiles.map(item => (item.id === id ? record : item))
      : [...profiles, record];
    const shouldActivate = input && input.activate === true || !activeId || activeId === id || nextList.length === 1;
    const nextActiveId = shouldActivate ? id : activeId;
    await chrome.storage.local.set({ [PROFILES_KEY]: nextList, [ACTIVE_PROFILE_KEY]: nextActiveId });
    let config = await readConfig();
    if (shouldActivate) {
      config = await writeConfig({
        backend: 'builtin',
        provider: record.provider,
        baseUrl: record.baseUrl,
        apiKey: record.apiKey,
        clearKey: !record.apiKey,
        model: record.model,
        temperature: record.temperature,
        maxTokens: record.maxTokens
      });
    }
    return { ok: true, id, profiles: nextList.map(maskProfile), activeId: nextActiveId, config: publicConfig(config) };
  }

  async function activateProfile(id, requestedModel) {
    const { profiles } = await readProfiles();
    const target = profiles.find(item => item.id === id);
    if (!target) return { ok: false, error: L('未找到该模型配置', 'Model profile not found') };
    const picked = String(requestedModel || '').trim();
    const models = normalizeModels(target.models, target.model);
    const nextModel = picked || target.model || models[0] || '';
    const nextModels = picked && !models.includes(picked) ? [...models, picked] : models;
    const nextProfiles = profiles.map(item => (
      item.id === target.id ? { ...item, model: nextModel, models: nextModels } : item
    ));
    await chrome.storage.local.set({ [PROFILES_KEY]: nextProfiles, [ACTIVE_PROFILE_KEY]: target.id });
    const config = await writeConfig({
      backend: 'builtin',
      provider: target.provider,
      baseUrl: target.baseUrl,
      apiKey: target.apiKey || '',
      clearKey: !target.apiKey,
      model: nextModel,
      temperature: target.temperature,
      maxTokens: target.maxTokens
    });
    return { ok: true, profiles: nextProfiles.map(maskProfile), activeId: target.id, config: publicConfig(config) };
  }

  async function deleteProfile(id) {
    const { profiles, activeId } = await readProfiles();
    const nextList = profiles.filter(item => item.id !== id);
    let nextActiveId = activeId === id ? (nextList[0] ? nextList[0].id : '') : activeId;
    await chrome.storage.local.set({ [PROFILES_KEY]: nextList, [ACTIVE_PROFILE_KEY]: nextActiveId });
    let config = await readConfig();
    if (activeId === id && nextList[0]) {
      const first = nextList[0];
      config = await writeConfig({
        backend: 'builtin',
        provider: first.provider,
        baseUrl: first.baseUrl,
        apiKey: first.apiKey || '',
        clearKey: !first.apiKey,
        model: first.model,
        temperature: first.temperature,
        maxTokens: first.maxTokens
      });
    }
    return { ok: true, profiles: nextList.map(maskProfile), activeId: nextActiveId, config: publicConfig(config) };
  }

  async function fetchRemoteModels(patch) {
    const current = await readConfig();
    let apiKey = (patch && typeof patch.apiKey === 'string' && patch.apiKey.trim()) ? patch.apiKey.trim() : '';
    const normalizeUrl = value => String(value || '').trim().replace(/\/+$/, '');
    const patchedBase = patch && patch.baseUrl ? normalizeUrl(patch.baseUrl) : '';
    if (!apiKey && patch && patch.profileId) {
      const { profiles } = await readProfiles();
      const found = profiles.find(p => p.id === patch.profileId);
      if (found && found.apiKey && (!patchedBase || patchedBase === normalizeUrl(found.baseUrl))) apiKey = found.apiKey;
    }
    if (!apiKey && (!patchedBase || patchedBase === normalizeUrl(current.baseUrl))) {
      apiKey = current.apiKey || '';
    }
    const baseUrl = String((patch && patch.baseUrl) || current.baseUrl || '').trim().replace(/\/+$/, '');
    if (!baseUrl) return { ok: false, error: L('请先填写接口地址 (Base URL)', 'Enter the API base URL first') };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const headers = {};
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const res = await fetch(`${baseUrl}/models`, { headers, signal: controller.signal });
      if (!res.ok) return { ok: false, error: L(`HTTP ${res.status}：无法读取 /models`, `HTTP ${res.status}: cannot read /models`) };
      const json = await res.json();
      const raw = Array.isArray(json && json.data) ? json.data : Array.isArray(json && json.models) ? json.models : [];
      const models = raw
        .map(item => (typeof item === 'string' ? item : item && (item.id || item.name || item.model)))
        .filter(Boolean);
      return { ok: true, models: [...new Set(models)].slice(0, 100) };
    } catch (error) {
      const message = error && error.name === 'AbortError' ? L('请求超时', 'request timed out') : error.message;
      return { ok: false, error: L(`读取模型列表失败：${message}`, `Failed to load the model list: ${message}`) };
    } finally {
      clearTimeout(timer);
    }
  }

  const clip = (value, max) => String(value == null ? '' : value).slice(0, max);

  function partText(parts) {
    if (!Array.isArray(parts)) return '';
    return parts.map(part => (part && part.type === 'text' && typeof part.text === 'string' ? part.text : '')).join('');
  }

  function sanitizeParts(parts) {
    if (!Array.isArray(parts)) return [];
    return parts.slice(-80).map(part => {
      if (part && part.type === 'reasoning') {
        return {
          type: 'reasoning',
          text: clip(part.text, 12000),
          step: Number(part.step) > 0 ? Math.min(999, Number(part.step)) : 0
        };
      }
      if (part && part.type === 'element' && part.element && typeof part.element === 'object') {
        const el = part.element;
        return {
          type: 'element',
          element: {
            tag: clip(el.tag, 32),
            id: clip(el.id, 80),
            classes: Array.isArray(el.classes) ? el.classes.slice(0, 6).map(c => clip(c, 48)) : [],
            selector: clip(el.selector, 400),
            frameIndex: Number.isInteger(el.frameIndex) ? el.frameIndex : -1,
            text: clip(el.text, 160),
            ariaLabel: clip(el.ariaLabel, 100),
            role: clip(el.role, 40),
            name: clip(el.name, 60),
            type: clip(el.type, 32),
            placeholder: clip(el.placeholder, 100),
            href: clip(el.href, 180),
            value: clip(el.value, 120),
            outerHTML: clip(el.outerHTML, 360),
            label: clip(el.label, 120),
            rect: el.rect && typeof el.rect === 'object' ? {
              x: Number(el.rect.x) || 0,
              y: Number(el.rect.y) || 0,
              width: Number(el.rect.width) || 0,
              height: Number(el.rect.height) || 0
            } : null,
            url: clip(el.url, 300),
            title: clip(el.title, 120)
          }
        };
      }
      if (!part || part.type !== 'tool') return { type: 'text', text: clip(part && part.text, 9000) };
      return {
        type: 'tool',
        callId: clip(part.callId, 80),
        name: clip(part.name, 60),
        args: part.args && typeof part.args === 'object' ? part.args : {},
        state: part.state === 'running' ? 'done' : ['done', 'error'].includes(part.state) ? part.state : 'done',
        ok: part.ok !== false,
        step: Number(part.step) > 0 ? Math.min(999, Number(part.step)) : 0,
        preview: clip(part.preview, 1500),
        ms: Number(part.ms) > 0 ? Math.min(600000, Number(part.ms)) : 0
      };
    });
  }

  function sanitizeMessage(message) {
    return {
      id: clip(message && message.id, 80),
      role: message && message.role === 'user' ? 'user' : 'assistant',
      parts: sanitizeParts(message && message.parts),
      error: clip(message && message.error, 600),
      ts: Number(message && message.ts) || Date.now()
    };
  }

  async function readSessionStore() {
    let raw = null;
    try {
      const keys = [SESSIONS_KEY, ...LEGACY_SESSIONS_KEYS];
      const data = await chrome.storage.local.get(keys);
      for (const key of keys) {
        if (data && data[key] !== undefined && data[key] !== null) {
          raw = data[key];
          if (key !== SESSIONS_KEY) {
            try {
              await chrome.storage.local.set({ [SESSIONS_KEY]: raw });
              await chrome.storage.local.remove(key);
            } catch (_) { }
          }
          break;
        }
      }
    } catch (_) { raw = null; }
    const store = raw && typeof raw === 'object' && raw.items && typeof raw.items === 'object'
      ? raw
      : { v: 1, order: [], items: {} };
    if (!Array.isArray(store.order)) store.order = Object.keys(store.items);
    store.order = store.order.filter(id => store.items[id]);
    for (const id of Object.keys(store.items)) if (!store.order.includes(id)) store.order.push(id);
    return store;
  }

  function sessionMeta(session) {
    const messages = Array.isArray(session.messages) ? session.messages : [];
    const first = messages.find(message => message.role === 'user');
    return {
      id: session.id,
      site: session.site || '',
      url: session.url || '',
      title: session.title || '',
      createdAt: session.createdAt || 0,
      updatedAt: session.updatedAt || 0,
      count: messages.length,
      preview: first ? clip(partText(first.parts).replace(/\s+/g, ' ').trim(), 60) : ''
    };
  }

  async function listSessions(site) {
    const store = await readSessionStore();
    return store.order
      .map(id => store.items[id])
      .filter(Boolean)
      .filter(item => !site || item.site === site)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .map(sessionMeta);
  }

  async function loadSession(id) {
    const store = await readSessionStore();
    return store.items[id] || null;
  }

  function trimStore(store) {
    while (store.order.length > MAX_SESSIONS) {
      const dropped = store.order.pop();
      delete store.items[dropped];
    }
    return store;
  }

  const textEncoder = new TextEncoder();
  function byteSize(value) {
    return textEncoder.encode(JSON.stringify(value)).length;
  }

  // 会话写入串行化：同一时间只有一个保存任务在读改写，其余排队，避免并发保存互相覆盖、抹掉别的会话消息
  let saveQueue = Promise.resolve();

  function queueWrite(task) {
    const result = saveQueue.then(() => task());
    saveQueue = result.then(() => { }, () => { });
    return result;
  }

  async function writeSession(session) {
    const store = await readSessionStore();
    const id = String(session.id);
    const prev = store.items[id] || {};
    const messages = (Array.isArray(session.messages) ? session.messages : [])
      .filter(message => message && message.role)
      .slice(-MAX_MESSAGES)
      .map(sanitizeMessage);
    const next = {
      id,
      site: clip(session.site || prev.site || '', 120),
      url: clip(session.url || prev.url || '', 600),
      title: clip(session.title || prev.title || '', 200),
      createdAt: Number(prev.createdAt) || Number(session.createdAt) || Date.now(),
      updatedAt: Date.now(),
      messages
    };
    store.items[id] = next;
    store.order = [id, ...store.order.filter(item => item !== id)];
    trimStore(store);
    let size = byteSize(store);
    while (size > MAX_STORE_BYTES && store.order.length > 1) {
      const dropped = store.order.pop();
      delete store.items[dropped];
      size = byteSize(store);
    }
    if (!messages.length) {
      delete store.items[id];
      store.order = store.order.filter(item => item !== id);
      await chrome.storage.local.set({ [SESSIONS_KEY]: store });
      return { ok: true, removed: true, id };
    }
    try {
      await chrome.storage.local.set({ [SESSIONS_KEY]: store });
    } catch (error) {
      return { ok: false, error: L('本地保存失败：', 'Failed to save locally: ') + error.message };
    }
    return { ok: true, id, meta: sessionMeta(next), session: next };
  }

  async function saveSession(session) {
    if (!session || !session.id) return { ok: false, error: L('缺少会话标识', 'Missing session id') };
    return await queueWrite(() => writeSession(session));
  }

  async function deleteSession(id) {
    const key = String(id || '');
    return await queueWrite(async () => {
      const store = await readSessionStore();
      delete store.items[key];
      store.order = store.order.filter(item => item !== key);
      await chrome.storage.local.set({ [SESSIONS_KEY]: store });
      return { ok: true, id: key };
    });
  }

  async function clearSiteSessions(site) {
    return await queueWrite(async () => {
      const store = await readSessionStore();
      const kept = store.order.filter(id => (store.items[id] || {}).site !== site);
      for (const id of store.order) if (!kept.includes(id)) delete store.items[id];
      store.order = kept;
      await chrome.storage.local.set({ [SESSIONS_KEY]: store });
      return { ok: true, site, keep: kept.length };
    });
  }

  let liveRuns = 0;
  let keepAliveTimer = null;

  function keepAliveTick() {
    try {
      if (chrome.runtime && typeof chrome.runtime.getPlatformInfo === 'function') {
        const pending = chrome.runtime.getPlatformInfo();
        if (pending && typeof pending.catch === 'function') pending.catch(() => { });
      }
    } catch (_) { }
  }

  function runStarted() {
    liveRuns += 1;
    if (!keepAliveTimer) keepAliveTimer = setInterval(keepAliveTick, 20000);
  }

  function runEnded() {
    liveRuns = Math.max(0, liveRuns - 1);
    if (!liveRuns && keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
  }

  async function runConversation({ tabId, messages, sessionId, signal, emit, confirm }) {
    const config = await readConfig();
    if (config.backend === 'dsh' && self.CORTEXA_DSH) {
      return await self.CORTEXA_DSH.run({ tabId, messages, sessionId, emit, signal, confirm, confirmRisky: config.confirmRisky, approvalMode: config.approvalMode });
    }
    if (config.backend === 'dsh' && !self.CORTEXA_DSH) {
      throw new Error(L('Cortexa Bridge 本地桥接模块未加载，请重新加载扩展', 'The Cortexa Bridge module is not loaded; reload the extension'));
    }
    return await converse({ tabId, messages, signal, emit, confirm, confirmRisky: config.confirmRisky, approvalMode: config.approvalMode });
  }

  let confirmSeq = 0;

  chrome.runtime.onConnect.addListener(port => {
    if (!port || port.name !== PORT_NAME) return;
    const runs = new Map();
    const confirms = new Map();
    let closed = false;

    const post = message => {
      if (closed) return;
      try { port.postMessage(message); } catch (_) { }
    };

    const requestConfirm = (requestId, signal, info) => new Promise((resolve, reject) => {
      if (closed || (signal && signal.aborted)) {
        reject(abortError());
        return;
      }
      confirmSeq += 1;
      const id = `cf_${Date.now().toString(36)}_${confirmSeq}`;
      const cleanup = () => {
        confirms.delete(id);
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        cleanup();
        reject(abortError());
      };
      confirms.set(id, {
        requestId,
        resolve: allow => { cleanup(); resolve(allow === true); },
        reject: error => { cleanup(); reject(error); }
      });
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      post({
        type: 'confirm',
        requestId,
        id,
        tool: info && info.tool,
        args: (info && info.args) || {},
        reason: (info && info.reason) || ''
      });
    });

    port.onMessage.addListener(async message => {
      if (!message || typeof message !== 'object') return;
      if (message.type === 'ABORT') {
        if (message.requestId) {
          const controller = runs.get(message.requestId);
          if (controller) controller.abort();
        } else {
          for (const controller of runs.values()) controller.abort();
        }
        return;
      }
      if (message.type === 'CONFIRM') {
        const entry = confirms.get(String(message.id || ''));
        if (entry && (!message.requestId || entry.requestId === message.requestId)) entry.resolve(message.allow === true);
        return;
      }
      if (message.type !== 'CHAT') return;
      let requestId = message.requestId || `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      if (runs.has(requestId)) requestId = `${requestId}_${Math.random().toString(36).slice(2, 6)}`;
      const controller = new AbortController();
      runs.set(requestId, controller);
      runStarted();
      const browser = self.CORTEXA_BROWSER;
      const runToken = browser && typeof browser.beginRun === 'function' ? browser.beginRun() : null;
      let cursorPhase = '';
      let activeCursorTabId = null;
      const setRunCursor = async (phase, label) => {
        if (!browser || typeof browser.cursor !== 'function' || controller.signal.aborted) return;
        if (phase && phase === cursorPhase) return;
        cursorPhase = phase || '';
        try {
          let tid = activeCursorTabId;
          if (!tid) {
            const tab = await resolveTab(message.tabId);
            if (tab && inspectable(tab.url)) tid = tab.id;
          }
          if (!tid) return;
          activeCursorTabId = tid;
          await browser.cursor(tid, { action: 'label', label });
        } catch (_) { }
      };
      post({ type: 'start', requestId });
      try {
        await self.CORTEXA_COMMON.ready;
        await setRunCursor('thinking', L('正在思考…', 'Thinking…'));
        const result = await runConversation({
          tabId: message.tabId,
          messages: message.messages,
          sessionId: message.sessionId,
          signal: controller.signal,
          emit: event => {
            if (event && typeof event === 'object') {
              if (typeof event.type === 'string' && event.type.startsWith('tool')) {
                cursorPhase = 'tool';
              } else if (event.type === 'reasoning' || event.type === 'step') {
                setRunCursor('thinking', L('正在思考…', 'Thinking…')).catch(() => { });
              } else if (event.type === 'delta' && event.text) {
                setRunCursor('responding', L('正在回复…', 'Responding…')).catch(() => { });
              }
            }
            post({ ...event, requestId });
          },
          confirm: info => {
            setRunCursor('confirm', L('等待确认…', 'Waiting for approval…')).catch(() => { });
            return requestConfirm(requestId, controller.signal, info);
          }
        });
        post({ type: 'done', requestId, answer: result.answer, usage: result.usage, context: result.context, steps: result.steps, budget: result.budget, exhausted: result.exhausted, budgetExhausted: result.budgetExhausted === true, stuck: result.stuck });
      } catch (error) {
        if ((error && error.name === 'AbortError') || controller.signal.aborted) post({ type: 'aborted', requestId });
        else post({ type: 'error', requestId, message: readableError(error) });
      } finally {
        for (const entry of [...confirms.values()]) {
          if (entry.requestId === requestId) entry.reject(abortError());
        }
        runs.delete(requestId);
        runEnded();
        if (runToken !== null && browser && typeof browser.endRun === 'function') browser.endRun(runToken);
      }
    });

    port.onDisconnect.addListener(() => {
      closed = true;
      for (const controller of runs.values()) {
        try { controller.abort(); } catch (_) { }
      }
      for (const entry of [...confirms.values()]) entry.reject(abortError());
    });
  });

  let activePickerTabId = null;

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message && (message.type === 'CORTEXA_ELEMENT_PICKED' || message.type === 'CORTEXA_PICKER_CANCELLED')) {
      activePickerTabId = null;
      return false;
    }
    if (!message || message.to !== 'agent') return false;
    (async () => {
      try {
        await self.CORTEXA_COMMON.ready;
        switch (message.type) {
          case 'AGENT_CONFIG_GET': {
            sendResponse({ ok: true, config: publicConfig(await readConfig()) });
            return;
          }
          case 'AGENT_CONFIG_SET': {
            const next = await writeConfig(message.patch || {});
            sendResponse({ ok: true, config: publicConfig(next) });
            return;
          }
          case 'AGENT_TEST': {
            const active = await readConfig();
            const patch = message.patch || null;
            const backend = patch && patch.backend ? patch.backend : active.backend;
            if (backend === 'dsh' && self.CORTEXA_DSH) {
              sendResponse(await self.CORTEXA_DSH.testConnection(patch));
              return;
            }
            sendResponse(await testConnection(patch));
            return;
          }
          case 'AGENT_DSH_MODELS': {
            if (!self.CORTEXA_DSH) {
              sendResponse({ ok: false, error: L('Cortexa Bridge 本地桥接模块未加载，请重新加载扩展', 'The Cortexa Bridge module is not loaded; reload the extension') });
              return;
            }
            sendResponse(await self.CORTEXA_DSH.listModels(message.patch || null));
            return;
          }
          case 'AGENT_DSH_REFRESH': {
            if (!self.CORTEXA_DSH) {
              sendResponse({ ok: false, error: L('Cortexa Bridge 本地桥接模块未加载，请重新加载扩展', 'The Cortexa Bridge module is not loaded; reload the extension') });
              return;
            }
            sendResponse(await self.CORTEXA_DSH.refreshProviders(message.patch || null));
            return;
          }
          case 'AGENT_PROFILES_LIST': {
            const { profiles, activeId } = await readProfiles();
            sendResponse({ ok: true, profiles: profiles.map(maskProfile), activeId });
            return;
          }
          case 'AGENT_PROFILE_SAVE': {
            sendResponse(await saveProfile(message.profile || {}));
            return;
          }
          case 'AGENT_PROFILE_ACTIVATE': {
            sendResponse(await activateProfile(String(message.id || ''), message.model));
            return;
          }
          case 'AGENT_PROFILE_DELETE': {
            sendResponse(await deleteProfile(String(message.id || '')));
            return;
          }
          case 'AGENT_MODELS_FETCH': {
            sendResponse(await fetchRemoteModels(message.patch || null));
            return;
          }
          case 'AGENT_CONTEXT': {
            sendResponse({ ok: true, context: await buildContext(message.tabId) });
            return;
          }
          case 'AGENT_PICKER_START': {
            const ready = await pageTab(message.tabId);
            if (ready.error) { sendResponse({ ok: false, error: ready.error }); return; }
            const fn = self.CORTEXA_PAGEFN && self.CORTEXA_PAGEFN.elementPicker;
            if (typeof fn !== 'function') { sendResponse({ ok: false, error: L('元素选取器未就绪，请重新加载扩展', 'Element picker is not ready; reload the extension') }); return; }
            if (activePickerTabId && activePickerTabId !== ready.tab.id) {
              try {
                await chrome.scripting.executeScript({ target: { tabId: activePickerTabId }, world: 'ISOLATED', func: fn, args: ['stop'] });
              } catch (_) { }
            }
            activePickerTabId = ready.tab.id;
            const labels = {
              banner: L('点击页面元素以选取 · 按 Esc 或右键取消', 'Click an element to select · Esc or right-click to cancel')
            };
            await chrome.scripting.executeScript({
              target: { tabId: ready.tab.id },
              world: 'ISOLATED',
              func: fn,
              args: ['start', labels]
            });
            sendResponse({ ok: true, tabId: ready.tab.id });
            return;
          }
          case 'AGENT_PICKER_STOP': {
            const targetId = message.tabId || activePickerTabId;
            activePickerTabId = null;
            const fn = self.CORTEXA_PAGEFN && self.CORTEXA_PAGEFN.elementPicker;
            if (targetId && typeof fn === 'function') {
              try {
                const tab = await resolveTab(targetId);
                if (tab && inspectable(tab.url)) {
                  await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    world: 'ISOLATED',
                    func: fn,
                    args: ['stop']
                  });
                }
              } catch (_) { }
            }
            sendResponse({ ok: true });
            return;
          }
          case 'AGENT_TOOLS': {
            sendResponse({ ok: true, tools: toolList() });
            return;
          }
          case 'AGENT_SESSION_LIST': {
            sendResponse({ ok: true, sessions: await listSessions(message.site || '') });
            return;
          }
          case 'AGENT_SESSION_GET': {
            const session = await loadSession(String(message.id || ''));
            sendResponse(session ? { ok: true, session } : { ok: false, error: L('会话不存在', 'Session not found') });
            return;
          }
          case 'AGENT_SESSION_SAVE': {
            sendResponse(await saveSession(message.session));
            return;
          }
          case 'AGENT_SESSION_DELETE': {
            sendResponse(await deleteSession(message.id));
            return;
          }
          case 'AGENT_SESSION_CLEAR_SITE': {
            sendResponse(await clearSiteSessions(String(message.site || '')));
            return;
          }
          case 'AGENT_DATA_EXPORT': {
            const raw = await chrome.storage.local.get(DATA_BACKUP_KEYS);
            const data = {};
            for (const key of DATA_BACKUP_KEYS) {
              if (raw && raw[key] !== undefined) data[key] = raw[key];
            }
            sendResponse({
              ok: true,
              payload: {
                app: 'cortexa',
                format: 1,
                exportedAt: new Date().toISOString(),
                extensionVersion: (chrome.runtime.getManifest && chrome.runtime.getManifest().version) || '0.0.0',
                data
              }
            });
            return;
          }
          case 'AGENT_DATA_IMPORT': {
            const incoming = message.payload && message.payload.data;
            if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
              sendResponse({ ok: false, error: L('备份文件格式不正确', 'Invalid backup file') });
              return;
            }
            const patch = {};
            for (const key of DATA_BACKUP_KEYS) {
              if (Object.prototype.hasOwnProperty.call(incoming, key)) patch[key] = incoming[key];
            }
            // 旧键归一：历史备份里的旧存储键自动映射到当前键
            const alias = {
              nxe_agent: CONFIG_KEY,
              mapus_agent: CONFIG_KEY,
              mapus_agent_sessions: SESSIONS_KEY,
              mapus_theme: THEME_KEY,
              mapus_model_profiles: PROFILES_KEY
            };
            for (const key of Object.keys(patch)) {
              const target = alias[key];
              if (!target) continue;
              if (patch[target] === undefined) patch[target] = patch[key];
              delete patch[key];
            }
            if (!Object.keys(patch).length) {
              sendResponse({ ok: false, error: L('备份文件里没有可恢复的数据', 'No restorable data in the backup') });
              return;
            }
            await chrome.storage.local.set(patch);
            sendResponse({ ok: true, restored: Object.keys(patch) });
            return;
          }
          case 'AGENT_SESSION_CLEAR_ALL': {
            await chrome.storage.local.set({ [SESSIONS_KEY]: { v: 1, order: [], items: {} } });
            sendResponse({ ok: true });
            return;
          }
          default:
            sendResponse({ ok: false, error: L('未知指令', 'Unknown command') });
        }
      } catch (error) {
        sendResponse({ ok: false, error: readableError(error) });
      }
    })();
    return true;
  });

  self.CORTEXA_AGENT = {
    readConfig,
    publicConfig,
    buildContext,
    runTool,
    executeTool,
    assessRisk,
    toolList,
    toolDefinitions,
    converse,
    testConnection,
    fetchRemoteModels,
    listSessions,
    loadSession,
    saveSession,
    deleteSession,
    defaultSystemPrompt: DEFAULT_SYSTEM_PROMPT
  };
})();
