import { send, hostOf, copyText, applyTheme } from './util.js';
import { applyLocale, t } from './i18n.js';

export const textOf = parts => (Array.isArray(parts) ? parts : [])
  .map(part => (part && part.type === 'text' ? part.text : ''))
  .join('');

export const elementOf = parts => {
  const found = (Array.isArray(parts) ? parts : []).find(part => part && part.type === 'element' && part.element);
  return found ? found.element : null;
};

export const elementSummary = el => {
  if (!el || typeof el !== 'object') return '';
  if (el.id) return `#${el.id}`;
  const raw = String(el.text || el.ariaLabel || el.placeholder || '').replace(/\s+/g, ' ').trim();
  if (raw) return `"${raw.slice(0, 24)}${raw.length > 24 ? '…' : ''}"`;
  if (Array.isArray(el.classes) && el.classes.length) return `.${el.classes[0]}`;
  if (el.selector && el.selector !== el.tag) return el.selector;
  return '';
};

export const formatElementContext = el => {
  if (!el || typeof el !== 'object') return '';
  const lines = ['[用户选中的网页元素]'];
  if (el.tag) lines.push(`- 标签: <${el.tag}>`);
  if (el.selector) lines.push(`- 选择器: ${el.selector}`);
  if (Number.isInteger(el.frameIndex) && el.frameIndex >= 0) lines.push(`- 所在 iframe: iframe[${el.frameIndex}]`);
  if (el.id) lines.push(`- id: #${el.id}`);
  if (Array.isArray(el.classes) && el.classes.length) lines.push(`- class: ${el.classes.join(' ')}`);
  if (el.text) lines.push(`- 文本: ${el.text}`);
  if (el.ariaLabel) lines.push(`- aria-label: ${el.ariaLabel}`);
  if (el.role) lines.push(`- role: ${el.role}`);
  if (el.name) lines.push(`- name: ${el.name}`);
  if (el.type) lines.push(`- type: ${el.type}`);
  if (el.placeholder) lines.push(`- placeholder: ${el.placeholder}`);
  if (el.value) lines.push(`- 当前值: ${el.value}`);
  if (el.href) lines.push(`- href: ${el.href}`);
  if (el.rect && (el.rect.width || el.rect.height)) {
    lines.push(`- 位置与尺寸: x=${Math.round(el.rect.x)}, y=${Math.round(el.rect.y)}, ${Math.round(el.rect.width)}×${Math.round(el.rect.height)}`);
  }
  if (el.url) lines.push(`- 所在页面: ${el.url}`);
  if (el.outerHTML) lines.push(`- HTML 片段: ${el.outerHTML}`);
  return lines.join('\n');
};

const uid = prefix => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

const shotIdOf = preview => {
  const match = /"shotId"\s*:\s*"([^"]+)"/.exec(String(preview || ''));
  return match ? match[1] : '';
};

const isSafeShot = url => typeof url === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(url);

const settleRunningTools = (parts, ok = false) => (Array.isArray(parts) ? parts : []).map(part => (
  part && part.type === 'tool' && part.state === 'running'
    ? { ...part, state: ok ? 'done' : 'error', ok }
    : part
));

const initial = () => ({
  view: 'chat',
  theme: 'auto',
  lang: 'auto',
  tabId: null,
  tabUrl: '',
  host: '',
  site: '',
  pageTitle: '',
  config: null,
  configLoaded: false,
  profiles: [],
  activeProfileId: '',
  sessions: [],
  sessionsLoaded: false,
  scope: 'all',
  drawer: false,
  session: null,
  messages: [],
  queue: [],
  confirms: [],
  streaming: false,
  error: null,
  step: null,
  exhausted: null,
  collapse: 'auto',
  toast: null,
  picking: false,
  pickedElement: null
});

export class AgentStore {
  constructor() {
    this.state = initial();
    this.listeners = new Set();
    this.port = null;
    this.requestId = null;
    this.tabId = undefined;
    this.saveTimer = null;
    this.toastTimer = null;
    this.shots = new Map();
    this.bootSeq = 0;
    this.openSeq = 0;
    this.scopeSeq = 0;
    // 会话切换代号：切换后旧会话的保存回复作废，避免用旧数据重排会话列表
    this.sessionGen = 0;
    // 保存请求序号 + 串行链：保证保存按顺序到达后台，旧快照不会盖掉新消息
    this.saveSeq = 0;
    this.saveChain = Promise.resolve();
    this.windowId = null;
    this._lastSave = 0;
  }

  getState = () => this.state;

  subscribe = listener => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  set(patch) {
    const next = typeof patch === 'function' ? patch(this.state) : patch;
    this.state = { ...this.state, ...next };
    for (const listener of this.listeners) listener();
  }

  notify(message, kind = 'info') {
    clearTimeout(this.toastTimer);
    this.set({ toast: { id: uid('t'), message: String(message || ''), kind } });
    this.toastTimer = setTimeout(() => {
      this.set({ toast: null });
    }, kind === 'error' ? 4200 : 2400);
  }

  setView(view) {
    this.set({ view: view === 'settings' ? 'settings' : 'chat', drawer: false });
  }

  async openSettingsTab() {
    const url = chrome.runtime.getURL('sidepanel/index.html?mode=settings');
    try {
      const tabs = await chrome.tabs.query({ url });
      if (tabs && tabs.length) {
        const target = tabs[0];
        await chrome.tabs.update(target.id, { active: true });
        if (target.windowId !== undefined) {
          try { await chrome.windows.update(target.windowId, { focused: true }); } catch (_) { }
        }
        return;
      }
      await chrome.tabs.create({ url });
    } catch (_) {
      this.setView('settings');
    }
  }

  tr(key, params) {
    return t(this.state.lang, key, params);
  }

  async init(options = {}) {
    this._settingsPage = Boolean(options.settingsPage);
    this.loadPreferences();
    this.bindStorageSync();
    await Promise.all([this.loadConfig(), this.loadProfiles()]);
    if (options.settingsPage) {
      this.set({ view: 'settings' });
      try { document.title = this.tr('app.settingsTitle'); } catch (_) { }
      return;
    }
    await this.syncActiveTab();
    try {
      const win = chrome.windows && chrome.windows.getCurrent ? await chrome.windows.getCurrent() : null;
      this.windowId = win && typeof win.id === 'number' ? win.id : null;
    } catch (_) { this.windowId = null; }
    this.bindTabListeners();
    this.bindPickerListener();
    await this.bootstrap();
  }

  bindPickerListener() {
    if (this._pickerBound) return;
    this._pickerBound = true;
    try {
      chrome.runtime.onMessage.addListener((message, sender) => {
        if (!message || typeof message !== 'object') return;
        const fromWin = sender && sender.tab && typeof sender.tab.windowId === 'number' ? sender.tab.windowId : null;
        if (this.windowId !== null && fromWin !== null && fromWin !== this.windowId) return;
        if (message.type === 'CORTEXA_ELEMENT_PICKED' && message.element) {
          this._pickerTabId = null;
          this.set({ picking: false, pickedElement: message.element });
        } else if (message.type === 'CORTEXA_PICKER_CANCELLED') {
          this._pickerTabId = null;
          if (this.state.picking) this.set({ picking: false });
        }
      });
    } catch (_) { }
  }

  bindStorageSync() {
    if (this._storageBound) return;
    this._storageBound = true;
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes) return;
        if (changes.cortexa_agent || changes.mapus_agent) this.loadConfig();
        if (changes.cortexa_model_profiles || changes.cortexa_active_profile) this.loadProfiles();
        const themeChange = changes.cortexa_theme || changes.mapus_theme;
        if (themeChange) {
          const next = themeChange.newValue;
          const mode = ['auto', 'dark', 'light'].includes(next) ? next : 'auto';
          applyTheme(mode);
          this.set({ theme: mode });
        }
        if (changes.cortexa_lang) {
          const next = changes.cortexa_lang.newValue;
          const lang = ['auto', 'zh', 'en'].includes(next) ? next : 'auto';
          applyLocale(lang);
          this.set({ lang });
          if (this._settingsPage) {
            try { document.title = t(lang, 'app.settingsTitle'); } catch (_) { }
          }
        }
        if (changes['agent.collapse']) {
          const next = changes['agent.collapse'].newValue;
          if (['auto', 'all', 'none'].includes(next)) this.set({ collapse: next });
        }
      });
    } catch (_) { }
  }

  loadPreferences() {
    try {
      chrome.storage.local.get(['agent.collapse', 'cortexa_theme', 'mapus_theme', 'cortexa_lang'], data => {
        const collapse = data && data['agent.collapse'];
        const hasNewTheme = Boolean(data) && data['cortexa_theme'] !== undefined;
        const theme = hasNewTheme ? data['cortexa_theme'] : (data && data['mapus_theme']);
        const lang = data && data['cortexa_lang'];
        // 旧版本的主题存储键迁移到当前键，避免升级后回到默认主题
        if (!hasNewTheme && data && data['mapus_theme'] !== undefined) {
          try {
            chrome.storage.local.set({ cortexa_theme: data['mapus_theme'] });
            chrome.storage.local.remove('mapus_theme');
          } catch (_) { }
        }
        const patch = {};
        if (collapse === 'auto' || collapse === 'all' || collapse === 'none') patch.collapse = collapse;
        if (theme === 'auto' || theme === 'dark' || theme === 'light') {
          patch.theme = theme;
          applyTheme(theme);
        } else {
          applyTheme('auto');
        }
        if (lang === 'auto' || lang === 'zh' || lang === 'en') {
          patch.lang = lang;
          applyLocale(lang);
        } else {
          applyLocale('auto');
        }
        if (Object.keys(patch).length) this.set(patch);
        if (this._settingsPage) {
          try { document.title = t(patch.lang || this.state.lang, 'app.settingsTitle'); } catch (_) { }
        }
      });
    } catch (_) {
      applyTheme('auto');
      applyLocale('auto');
    }
  }

  setLang(next) {
    const lang = ['auto', 'zh', 'en'].includes(next) ? next : 'auto';
    applyLocale(lang);
    this.set({ lang });
    if (this._settingsPage) {
      try { document.title = t(lang, 'app.settingsTitle'); } catch (_) { }
    }
    try { chrome.storage.local.set({ cortexa_lang: lang }); } catch (_) { }
  }

  setTheme(next) {
    const mode = ['auto', 'dark', 'light'].includes(next) ? next : 'auto';
    applyTheme(mode);
    this.set({ theme: mode });
    try { chrome.storage.local.set({ cortexa_theme: mode }); } catch (_) { }
  }

  cycleTheme() {
    const order = ['auto', 'dark', 'light'];
    const next = order[(order.indexOf(this.state.theme) + 1) % order.length];
    this.setTheme(next);
  }

  setCollapse(mode) {
    if (!['auto', 'all', 'none'].includes(mode)) return;
    this.set({ collapse: mode });
    try { chrome.storage.local.set({ 'agent.collapse': mode }); } catch (_) { }
  }

  bindTabListeners() {
    if (this._tabBound) return;
    this._tabBound = true;
    try {
      chrome.tabs.onActivated.addListener(() => { this.syncActiveTab(); });
      chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
        if (!tab || !tab.active) return;
        if (this.windowId !== null && tab.windowId !== undefined && tab.windowId !== this.windowId) return;
        if (changeInfo.url || changeInfo.title || changeInfo.status === 'complete') {
          this.updateTab(tab);
        }
      });
    } catch (_) { }
  }

  async syncActiveTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) {
        this.updateTab(tab);
        return;
      }
    } catch (_) { }
    const reply = await send({ type: 'CORTEXA_ACTIVE_TAB' });
    if (reply && reply.ok && reply.tab) this.updateTab(reply.tab);
  }

  updateTab(tab) {
    const prevTabId = this.tabId;
    const prevUrl = this.state.tabUrl;
    const tabId = tab ? tab.id : null;
    const tabUrl = (tab && tab.url) || '';
    const host = hostOf(tabUrl);
    this.tabId = tabId;
    if (this.state.picking && (tabId !== prevTabId || (prevUrl && tabUrl && tabUrl !== prevUrl))) {
      this.stopPicker(prevTabId);
    }
    this.set({
      tabId,
      tabUrl,
      host,
      site: host,
      pageTitle: (tab && tab.title) || ''
    });
  }

  currentTabId() {
    return this.state.tabId;
  }

  ready() {
    const config = this.state.config;
    if (!config) return false;
    if (config.backend === 'dsh') return Boolean(config.dshUrl);
    return !!(config.baseUrl && config.model);
  }

  harness() {
    const config = this.state.config;
    return !!(config && config.backend === 'dsh');
  }

  async loadConfig() {
    const reply = await send({ to: 'agent', type: 'AGENT_CONFIG_GET' });
    const config = reply && reply.ok ? reply.config : null;
    this.set({ config, configLoaded: true });
    return config;
  }

  async patchConfig(patch) {
    const reply = await send({ to: 'agent', type: 'AGENT_CONFIG_SET', patch });
    if (!reply || !reply.ok) {
      this.notify((reply && reply.error) || this.tr('toast.configSaveErr'), 'error');
      return false;
    }
    this.set({ config: reply.config });
    return true;
  }

  async testConnection(patch) {
    return await send({ to: 'agent', type: 'AGENT_TEST', patch });
  }

  async listDshModels(patch) {
    return await send({ to: 'agent', type: 'AGENT_DSH_MODELS', patch });
  }

  async refreshBridge(patch) {
    const reply = await send({ to: 'agent', type: 'AGENT_DSH_REFRESH', patch });
    if (!reply || !reply.ok) {
      this.notify((reply && reply.error) || this.tr('toast.bridgeRefreshErr'), 'error');
      return reply || { ok: false, error: this.tr('toast.bridgeRefreshErr') };
    }
    return reply;
  }

  async loadProfiles() {
    const reply = await send({ to: 'agent', type: 'AGENT_PROFILES_LIST' });
    if (reply && reply.ok) {
      this.set({ profiles: reply.profiles || [], activeProfileId: reply.activeId || '' });
    }
  }

  async saveProfile(profile) {
    const reply = await send({ to: 'agent', type: 'AGENT_PROFILE_SAVE', profile });
    if (!reply || !reply.ok) {
      this.notify((reply && reply.error) || this.tr('toast.profileSaveErr'), 'error');
      return reply || { ok: false, error: this.tr('toast.profileSaveErr') };
    }
    this.set({
      profiles: reply.profiles || [],
      activeProfileId: reply.activeId || '',
      ...(reply.config ? { config: reply.config } : {})
    });
    return reply;
  }

  async activateProfile(id, model) {
    const reply = await send({
      to: 'agent',
      type: 'AGENT_PROFILE_ACTIVATE',
      id,
      ...(model ? { model } : {})
    });
    if (!reply || !reply.ok) {
      this.notify((reply && reply.error) || this.tr('toast.switchErr'), 'error');
      return false;
    }
    this.set({
      profiles: reply.profiles || [],
      activeProfileId: reply.activeId || '',
      ...(reply.config ? { config: reply.config } : {})
    });
    const active = (reply.profiles || []).find(p => p.id === id);
    const label = model || (active ? active.name : this.tr('toast.selectedModel'));
    this.notify(this.tr('toast.switched', { name: label }));
    return true;
  }

  async activateBridge(provider, model) {
    const patch = { backend: 'dsh' };
    if (provider !== undefined) patch.dshProvider = String(provider || '');
    if (model !== undefined) patch.dshModel = String(model || '');
    const ok = await this.patchConfig(patch);
    if (ok) {
      const label = patch.dshModel || patch.dshProvider || this.tr('composer.bridgeLabel');
      this.notify(this.tr('toast.switched', { name: label }));
    }
    return ok;
  }

  async deleteProfile(id) {
    const reply = await send({ to: 'agent', type: 'AGENT_PROFILE_DELETE', id });
    if (!reply || !reply.ok) {
      this.notify((reply && reply.error) || this.tr('toast.deleteErr'), 'error');
      return false;
    }
    this.set({
      profiles: reply.profiles || [],
      activeProfileId: reply.activeId || '',
      ...(reply.config ? { config: reply.config } : {})
    });
    this.notify(this.tr('toast.profileDeleted'));
    return true;
  }

  async fetchModels(patch) {
    return await send({ to: 'agent', type: 'AGENT_MODELS_FETCH', patch });
  }

  toggleContext() {
    const config = this.state.config;
    if (!config) return;
    this.patchConfig({ autoContext: config.autoContext === false });
  }

  providerList() {
    const raw = this.state.config && this.state.config.providers;
    if (Array.isArray(raw)) return raw.filter(item => item && item.id);
    if (raw && typeof raw === 'object') return Object.keys(raw).map(id => ({ id, ...(raw[id] || {}) }));
    return [];
  }

  async selectProvider(id) {
    const preset = this.providerList().find(item => item.id === id);
    if (!preset) return;
    const patch = { backend: 'builtin', provider: preset.id };
    if (preset.baseUrl) patch.baseUrl = preset.baseUrl;
    if (preset.model) patch.model = preset.model;
    const ok = await this.patchConfig(patch);
    if (ok) this.notify(this.tr('toast.switched', { name: preset.label || preset.id }));
  }

  async bootstrap() {
    const seq = ++this.bootSeq;
    this.sessionGen += 1;
    // 先把待保存的消息落盘并清掉定时器，否则 400ms 后的 flush 会因为会话已切换而丢消息
    if (this.saveTimer) await this.flush();
    this.discard();
    if (!this.state.configLoaded) await this.loadConfig();
    if (seq !== this.bootSeq) return;
    this.set({ messages: [], session: null, error: null, drawer: false });
    const reply = await send({ to: 'agent', type: 'AGENT_SESSION_LIST', site: '' });
    if (seq !== this.bootSeq) return;
    const list = reply && reply.ok && Array.isArray(reply.sessions) ? reply.sessions : [];
    this.set({ sessions: list, sessionsLoaded: true });
    if (list.length) await this.openSession(list[0].id, true);
    else this.newSession();
  }

  async loadSessions() {
    const seq = ++this.scopeSeq;
    const scope = this.state.scope;
    const site = scope === 'site' ? this.state.site : '';
    const reply = await send({ to: 'agent', type: 'AGENT_SESSION_LIST', site });
    if (seq !== this.scopeSeq || scope !== this.state.scope) return;
    if (!reply || !reply.ok) return;
    this.set({ sessions: reply.sessions || [], sessionsLoaded: true });
  }

  setScope(scope) {
    if (this.state.scope === scope) return;
    this.set({ scope });
    this.loadSessions();
  }

  toggleDrawer(open) {
    const next = typeof open === 'boolean' ? open : !this.state.drawer;
    this.set({ drawer: next });
    if (next) this.loadSessions();
  }

  async openSession(id, silent) {
    if (this.state.session && this.state.session.id === id && this.state.messages.length) {
      this.set({ drawer: false, view: 'chat' });
      return;
    }
    const seq = ++this.openSeq;
    if (this.saveTimer) this.flush();
    this.sessionGen += 1;
    this.discard();
    const reply = await send({ to: 'agent', type: 'AGENT_SESSION_GET', id });
    if (seq !== this.openSeq) return;
    if (!reply || !reply.ok || !reply.session) {
      if (!silent) this.notify(this.tr('toast.sessionOpenErr'), 'error');
      return;
    }
    const session = reply.session;
    this.set({
      view: 'chat',
      session: {
        id: session.id,
        site: session.site || '',
        url: session.url || '',
        title: session.title || '',
        createdAt: session.createdAt || Date.now()
      },
      messages: (session.messages || []).map(message => ({
        ...message,
        parts: settleRunningTools(message.parts || [])
      })),
      queue: [],
      confirms: [],
      streaming: false,
      error: null,
      step: null,
      exhausted: null,
      drawer: false
    });
  }

  newSession() {
    if (this.saveTimer) this.flush();
    this.sessionGen += 1;
    this.openSeq += 1;
    this.discard();
    this.set({
      view: 'chat',
      session: {
        id: uid('s'),
        site: this.state.site,
        url: this.state.tabUrl || '',
        title: this.state.pageTitle,
        createdAt: Date.now()
      },
      messages: [],
      queue: [],
      confirms: [],
      streaming: false,
      error: null,
      step: null,
      exhausted: null,
      drawer: false
    });
  }

  async removeSession(id) {
    const isCurrent = this.state.session && this.state.session.id === id;
    if (isCurrent) {
      // 删除前先落盘，当前会话最后一条回复才不会丢
      if (this.saveTimer) await this.flush();
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
      this.sessionGen += 1;
    }
    await send({ to: 'agent', type: 'AGENT_SESSION_DELETE', id });
    this.set({ sessions: this.state.sessions.filter(item => item.id !== id) });
    if (isCurrent) {
      this.discard();
      this.set({ messages: [] });
      this.newSession();
    }
  }

  async exportData() {
    const reply = await send({ to: 'agent', type: 'AGENT_DATA_EXPORT' });
    return reply && reply.ok ? reply.payload : null;
  }

  async importData(payload) {
    const reply = await send({ to: 'agent', type: 'AGENT_DATA_IMPORT', payload });
    if (!reply || !reply.ok) return reply || { ok: false, error: this.tr('toast.importFailed') };
    await this.loadConfig();
    await this.loadProfiles();
    await this.loadSessions();
    this.notify(this.tr('toast.importDone', { count: (reply.restored || []).length }));
    return reply;
  }

  async clearAllSessions() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.discard();
    this.set({ messages: [] });
    await send({ to: 'agent', type: 'AGENT_SESSION_CLEAR_ALL' });
    this.shots.clear();
    this.set({ sessions: [] });
    this.newSession();
    this.notify(this.tr('toast.sessionsCleared'));
  }

  abort() {
    if (this.port && this.requestId) {
      try {
        this.port.postMessage({ type: 'ABORT', requestId: this.requestId });
      } catch (_) { }
    }
    this.requestId = null;
    const messages = this.state.messages.slice();
    const last = messages[messages.length - 1];
    if (last && last.role === 'assistant') {
      if (!last.parts.length && !last.error) messages.pop();
      else messages[messages.length - 1] = { ...last, parts: settleRunningTools(last.parts), aborted: true };
    }
    // 停止后要清掉上一轮的「已用满 N 步」横幅与旧错误
    this.set({ messages, streaming: false, step: null, confirms: [], exhausted: null, error: null });
    this.save();
  }

  discard() {
    if (this.requestId && this.port) {
      try {
        this.port.postMessage({ type: 'ABORT', requestId: this.requestId });
      } catch (_) { }
    }
    this.requestId = null;
    this.set({ streaming: false, confirms: [] });
  }

  respondConfirm(id, allow) {
    const item = this.state.confirms.find(entry => entry.id === id);
    if (!item) return;
    this.set({ confirms: this.state.confirms.filter(entry => entry.id !== id) });
    if (!this.port) return;
    try {
      this.port.postMessage({ type: 'CONFIRM', requestId: item.requestId, id, allow: Boolean(allow) });
    } catch (_) { }
  }

  connect() {
    if (this.port) return this.port;
    try {
      if (!this.shotListener) {
        this.shotListener = message => {
          if (message && message.type === 'CORTEXA_SHOT' && message.shot) this.attachShot(message.shot);
        };
        try { chrome.runtime.onMessage.addListener(this.shotListener); } catch (_) { }
      }
      const port = chrome.runtime.connect({ name: 'cortexa-agent' });
      port.onMessage.addListener(event => this.onEvent(event));
      port.onDisconnect.addListener(() => {
        this.port = null;
        if (this.state.streaming) this.finish({ type: 'error', message: this.tr('err.disconnected') });
      });
      this.port = port;
    } catch (error) {
      this.finish({ type: 'error', message: this.tr('err.connectFailed', { msg: error.message }) });
    }
    return this.port;
  }

  async togglePicker() {
    if (this.state.picking) {
      await this.stopPicker();
      return false;
    }
    const tabId = this.currentTabId();
    const reply = await send({ to: 'agent', type: 'AGENT_PICKER_START', tabId });
    if (!reply || !reply.ok) {
      this.notify((reply && reply.error) || this.tr('toast.pickerErr'), 'error');
      return false;
    }
    this._pickerTabId = reply.tabId || tabId;
    this.set({ picking: true });
    return true;
  }

  async stopPicker(tabId) {
    const target = tabId !== undefined ? tabId : (this._pickerTabId || this.currentTabId());
    this._pickerTabId = null;
    if (this.state.picking) this.set({ picking: false });
    await send({ to: 'agent', type: 'AGENT_PICKER_STOP', tabId: target }).catch(() => { });
  }

  clearPickedElement() {
    if (this.state.pickedElement) this.set({ pickedElement: null });
  }

  history() {
    const list = [];
    for (const message of this.state.messages) {
      const text = textOf(message.parts).trim();
      if (message.role === 'user') {
        const el = elementOf(message.parts);
        const ctx = el ? formatElementContext(el) : '';
        const content = ctx ? (text ? `${ctx}\n\n${text}` : ctx) : text;
        if (content) list.push({ role: 'user', content });
        continue;
      }
      const tools = (message.parts || [])
        .filter(part => part && part.type === 'tool' && part.callId && part.name)
        .map(part => ({ id: part.callId, name: part.name, args: part.args || {}, ok: part.ok !== false, preview: part.preview || '' }));
      if (!text && !tools.length) continue;
      list.push({ role: 'assistant', content: text, tools });
    }
    return list;
  }

  continueRun() {
    if (this.state.streaming) return false;
    return this.send(this.tr('agent.continuePrompt'));
  }

  enqueue(text, picked) {
    const content = String(text || '').trim();
    const element = picked !== undefined ? picked : this.state.pickedElement;
    if (!content) return false;
    if (!this.state.streaming && !this.state.queue.length) {
      return this.send(content, element);
    }
    const item = { id: uid('q'), text: content, element: element || null, ts: Date.now() };
    this.set({ queue: this.state.queue.concat([item]), ...(picked === undefined ? { pickedElement: null } : {}) });
    if (!this.state.streaming) this.drainQueue();
    return true;
  }

  removeQueued(id) {
    this.set({ queue: this.state.queue.filter(item => item.id !== id) });
  }

  clearQueue() {
    this.set({ queue: [] });
  }

  cutIn(idOrText, isRawText = false) {
    if (!this.ready()) {
      this.notify(this.tr('toast.configureFirst'), 'error');
      return false;
    }
    let text = '';
    let element = null;
    if (isRawText) {
      text = String(idOrText || '').trim();
      element = this.state.pickedElement;
    } else {
      const target = this.state.queue.find(item => item.id === idOrText);
      if (!target) return false;
      text = target.text;
      element = target.element || null;
      this.set({ queue: this.state.queue.filter(item => item.id !== idOrText) });
    }
    if (!text) return false;
    if (this.state.streaming) this.abort();
    return this.send(text, element);
  }

  drainQueue() {
    if (this.state.streaming || !this.state.queue.length) return false;
    if (!this.ready()) return false;
    const [next, ...rest] = this.state.queue;
    this.set({ queue: rest });
    if (next && next.text) return this.send(next.text, next.element || null);
    return false;
  }

  send(text, picked) {
    const content = String(text || '').trim();
    const element = picked !== undefined ? picked : this.state.pickedElement;
    if (!content) return false;
    if (this.state.streaming) {
      return this.enqueue(content, element);
    }
    if (!this.ready()) {
      this.notify(this.tr('toast.configureFirst'), 'error');
      this.openSettingsTab();
      return false;
    }
    if (this.state.picking) this.stopPicker();
    if (!this.state.session) this.newSession();
    const userParts = element
      ? [{ type: 'element', element }, { type: 'text', text: content }]
      : [{ type: 'text', text: content }];
    const messages = this.state.messages.concat([
      { id: uid('m'), role: 'user', parts: userParts, ts: Date.now() },
      { id: uid('m'), role: 'assistant', parts: [], ts: Date.now() }
    ]);
    this.set({
      messages,
      error: null,
      streaming: true,
      step: null,
      exhausted: null,
      confirms: [],
      ...(picked === undefined || picked === this.state.pickedElement ? { pickedElement: null } : {})
    });
    this.save();
    const port = this.connect();
    if (!port) return false;
    this.requestId = uid('req');
    try {
      port.postMessage({
        type: 'CHAT',
        requestId: this.requestId,
        tabId: this.currentTabId(),
        sessionId: this.state.session ? this.state.session.id : '',
        messages: this.history()
      });
    } catch (error) {
      this.finish({ type: 'error', message: this.tr('err.sendFailed', { msg: error.message }) });
      return false;
    }
    return true;
  }

  retry() {
    if (this.state.streaming) return false;
    if (!this.ready()) {
      this.notify(this.tr('toast.configureFirst'), 'error');
      return false;
    }
    const messages = this.state.messages.slice();
    if (messages.length && messages[messages.length - 1].role === 'assistant') {
      messages.pop();
    }
    const lastUser = messages.length && messages[messages.length - 1].role === 'user'
      ? messages.pop()
      : null;
    if (!lastUser) return false;
    this.set({ messages });
    return this.send(textOf(lastUser.parts), elementOf(lastUser.parts));
  }

  copy(text) {
    copyText(text).then(ok => this.notify(ok ? this.tr('toast.copied') : this.tr('toast.copyFailed'), ok ? 'info' : 'error'));
  }

  onEvent(event) {
    if (!event || typeof event !== 'object') return;
    if (!this.requestId && event.requestId) return;
    if (event.requestId && event.requestId !== this.requestId) return;
    if (event.type === 'start') {
      this.set({ streaming: true, error: null });
      return;
    }
    if (event.type === 'step') {
      if (this.harness()) {
        this.set({ step: { index: 0, total: 0, harness: true } });
        return;
      }
      this.set({ step: { index: Number(event.index) || 1, total: Number(event.total) || 0 } });
      return;
    }
    if (event.type === 'delta') {
      this.appendText(event.text);
      return;
    }
    if (event.type === 'reasoning') {
      this.appendReasoning(event.text, event.step);
      return;
    }
    if (event.type === 'tool') {
      this.pushTool(event);
      return;
    }
    if (event.type === 'tool_result') {
      this.finishTool(event);
      return;
    }
    if (event.type === 'confirm') {
      if (!event.id) return;
      const item = {
        id: String(event.id),
        requestId: event.requestId || this.requestId,
        tool: String(event.tool || ''),
        args: event.args && typeof event.args === 'object' ? event.args : {},
        reason: String(event.reason || '')
      };
      this.set({ confirms: this.state.confirms.filter(entry => entry.id !== item.id).concat([item]) });
      return;
    }
    if (event.type === 'done') {
      this.finish(event);
      return;
    }
    if (event.type === 'aborted') {
      this.finish(event, true);
      return;
    }
    if (event.type === 'error') this.finish(event);
  }

  patchLast(updater) {
    const messages = this.state.messages.slice();
    const index = messages.length - 1;
    if (index < 0 || messages[index].role !== 'assistant') return false;
    messages[index] = updater(messages[index]);
    this.set({ messages });
    return true;
  }

  maybeSaveWhileStreaming() {
    const now = Date.now();
    if (now - this._lastSave > 2000) {
      this._lastSave = now;
      this.save();
    }
  }

  appendText(text) {
    if (!text) return;
    this.patchLast(last => {
      const parts = last.parts.slice();
      const tail = parts[parts.length - 1];
      if (tail && tail.type === 'text') parts[parts.length - 1] = { ...tail, text: tail.text + text };
      else parts.push({ type: 'text', text });
      return { ...last, parts };
    });
    this.maybeSaveWhileStreaming();
  }

  appendReasoning(text, step) {
    if (!text) return;
    this.patchLast(last => {
      const parts = last.parts.slice();
      const tail = parts[parts.length - 1];
      const index = this.harness() ? 0 : Number(step) || 0;
      if (tail && tail.type === 'reasoning' && (tail.step || 0) === index) {
        parts[parts.length - 1] = { ...tail, text: tail.text + text };
      } else {
        parts.push({ type: 'reasoning', text, step: index });
      }
      return { ...last, parts };
    });
    this.maybeSaveWhileStreaming();
  }

  pushTool(event) {
    this.patchLast(last => ({
      ...last,
      parts: last.parts.concat([{
        type: 'tool',
        callId: event.id || uid('call'),
        name: event.name || 'tool',
        args: event.args && typeof event.args === 'object' ? event.args : {},
        step: this.harness() ? 0 : Number(event.step) || 0,
        state: 'running',
        ok: null,
        preview: '',
        startedAt: Date.now(),
        ms: 0
      }])
    }));
  }

  finishTool(event) {
    this.patchLast(last => {
      const parts = last.parts.slice();
      for (let index = parts.length - 1; index >= 0; index--) {
        const part = parts[index];
        if (part.type !== 'tool') continue;
        if (event.id && part.callId && part.callId !== event.id) continue;
        if (!event.id && part.state !== 'running') continue;
        const shotId = shotIdOf(event.preview);
        const shot = shotId ? (this.shots.get(shotId) || '') : '';
        parts[index] = {
          ...part,
          state: event.ok === false ? 'error' : 'done',
          ok: event.ok !== false,
          preview: event.preview || '',
          shot: isSafeShot(shot) ? shot : '',
          shotId: shotId || '',
          ms: part.startedAt ? Date.now() - part.startedAt : part.ms || 0
        };
        break;
      }
      return { ...last, parts };
    });
    this.save();
  }

  attachShot(shot) {
    if (!shot || !shot.id || !isSafeShot(shot.dataUrl)) return;
    if (this.shots.size >= 24) {
      const oldest = this.shots.keys().next().value;
      if (oldest) this.shots.delete(oldest);
    }
    this.shots.set(shot.id, shot.dataUrl);
    const messages = this.state.messages.slice();
    let touched = false;
    for (let index = messages.length - 1; index >= 0 && !touched; index--) {
      const parts = messages[index].parts || [];
      for (let inner = parts.length - 1; inner >= 0; inner--) {
        const part = parts[inner];
        if (part && part.type === 'tool' && shotIdOf(part.preview) === shot.id) {
          const next = parts.slice();
          next[inner] = { ...part, shot: shot.dataUrl, shotId: shot.id };
          messages[index] = { ...messages[index], parts: next };
          touched = true;
          break;
        }
      }
    }
    if (touched) this.set({ messages });
  }

  finish(event, aborted) {
    const isError = event.type === 'error';
    const messages = this.state.messages.slice();
    const last = messages[messages.length - 1];
    if (last && last.role === 'assistant') {
      if (aborted && !last.parts.length) {
        messages.pop();
      } else {
        const text = textOf(last.parts);
        const baseParts = settleRunningTools(last.parts, !isError && !aborted);
        const parts = !text && event.answer
          ? baseParts.concat([{ type: 'text', text: event.answer }])
          : baseParts;
        messages[messages.length - 1] = {
          ...last,
          parts,
          aborted: aborted === true,
          error: isError ? (event.message || this.tr('err.modelFailed')) : '',
          usage: event.usage || last.usage || null
        };
      }
      this.set({ messages });
    }
    this.requestId = null;
    this.set({
      streaming: false,
      step: null,
      confirms: [],
      // 桥接模式下只有桥接明确回报步数用尽（budgetExhausted）才显示「已用满 N 步 · 继续执行」
      exhausted: event.exhausted && !aborted && (!this.harness() || event.budgetExhausted === true)
        ? { steps: Number(event.steps) || 0, budget: Number(event.budget) || Number(event.steps) || 0 }
        : null,
      error: isError ? (event.message || this.tr('err.modelFailed')) : null
    });
    this.save();
    if (!isError && !aborted && this.state.queue.length) {
      queueMicrotask(() => this.drainQueue());
    }
  }

  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 400);
  }

  async flush() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const session = this.state.session;
    if (!session) return;
    const gen = this.sessionGen;
    const seq = ++this.saveSeq;
    const messages = this.state.messages.slice().map(msg => ({
      ...msg,
      parts: (msg.parts || []).map(part => (part && part.type === 'tool' ? { ...part, shot: undefined } : part))
    }));
    const tail = messages[messages.length - 1];
    if (tail && tail.role === 'assistant' && !tail.parts.length && !tail.error) messages.pop();
    if (!messages.length) return;
    // 写入必须按发出的先后到达后台，否则旧快照会把新消息盖掉，所以这里串行排队
    this.saveChain = this.saveChain
      .then(() => send({
        to: 'agent',
        type: 'AGENT_SESSION_SAVE',
        session: {
          id: session.id,
          site: session.site,
          url: session.url,
          title: session.title,
          createdAt: session.createdAt,
          messages
        }
      }))
      .catch(error => ({ ok: false, error: (error && error.message) || String(error) }));
    const reply = await this.saveChain;
    if (!reply || !reply.ok) {
      // 保存失败要能被用户看到，否则消息静默丢失
      this.notify(this.tr('toast.sessionSaveErr', { error: (reply && reply.error) || '' }), 'error');
      return;
    }
    if (!reply.meta) return;
    // 过期回复（会话已切换或已有更新的保存）直接丢弃，避免用旧数据重排会话列表
    if (gen !== this.sessionGen || seq !== this.saveSeq) return;
    if (this.state.scope === 'site' && reply.meta.site !== this.state.site) return;
    const rest = this.state.sessions.filter(item => item.id !== reply.meta.id);
    this.set({ sessions: [reply.meta, ...rest], sessionsLoaded: true });
  }
}
