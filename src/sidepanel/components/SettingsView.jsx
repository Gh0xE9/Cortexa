import { useEffect, useRef, useState } from 'react';
import { appVersion, BRIDGE_URLS, buildBridgePrompt, providerLabel, t } from '../i18n.js';
import { copyText, visibleBridgeProviders } from '../util.js';
import {
  IconBack,
  IconCaretDown,
  IconCheck,
  IconClose,
  IconCopy,
  IconCpu,
  IconDatabase,
  IconDownload,
  IconExternal,
  IconPlus,
  IconSliders,
  IconTerminal,
  IconTrash
} from './icons.jsx';

const LOGO_URL = chrome.runtime.getURL('icons/icon64.png');

const SECTION_IDS = [
  { id: 'model', labelKey: 'settings.sec.model', descKey: 'settings.sec.modelDesc', icon: IconCpu },
  { id: 'prompt', labelKey: 'settings.sec.prompt', descKey: 'settings.sec.promptDesc', icon: IconTerminal },
  { id: 'appearance', labelKey: 'settings.sec.appearance', descKey: 'settings.sec.appearanceDesc', icon: IconSliders },
  { id: 'data', labelKey: 'settings.sec.data', descKey: 'settings.sec.dataDesc', icon: IconDatabase }
];

const STEP_PRESETS = [
  { value: 15, titleKey: 'settings.strategy.light', subKey: 'settings.strategy.lightSub' },
  { value: 40, titleKey: 'settings.strategy.std', subKey: 'settings.strategy.stdSub' },
  { value: 80, titleKey: 'settings.strategy.deep', subKey: 'settings.strategy.deepSub' },
  { value: 150, titleKey: 'settings.strategy.long', subKey: 'settings.strategy.longSub' }
];

const BLANK_FORM = () => ({
  id: '',
  name: '',
  provider: 'ollama',
  baseUrl: 'http://127.0.0.1:11434/v1',
  apiKey: '',
  hasKey: false,
  keyHint: '',
  model: '',
  models: [],
  temperature: '0.3',
  maxTokens: '4096'
});

function parseModelInput(raw) {
  return String(raw || '')
    .split(/[\n,]+/)
    .map(s => s.trim())
    .filter(Boolean);
}

function mergeModels(list, extra) {
  const out = [];
  for (const item of [...(list || []), ...(extra || [])]) {
    const text = String(item || '').trim();
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}

function CxSelect({ value, options, onChange, placeholder }) {
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const wrapRef = useRef(null);

  const toggleOpen = () => {
    setOpen(prev => {
      const next = !prev;
      if (next && wrapRef.current) {
        const rect = wrapRef.current.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        setDropUp(spaceBelow < 250 && spaceAbove > spaceBelow);
      }
      return next;
    });
  };

  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = e => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = options.find(opt => opt.value === value);

  return (
    <div className={`cx-select${open ? ' open' : ''}${dropUp ? ' drop-up' : ''}`} ref={wrapRef}>
      <button type="button" className="cx-select-trigger" onClick={toggleOpen}>
        <span className="cx-select-val">
          <span>{current ? current.label : placeholder}</span>
          {current && current.badge ? (
            <em className={current.badgeKind === 'ok' ? 'cx-badge-active' : 'cx-badge-local'}>
              {current.badge}
            </em>
          ) : null}
        </span>
        <span className="cx-select-caret"><IconCaretDown /></span>
      </button>
      {open ? (
        <div className="cx-select-menu" role="listbox">
          {options.map(opt => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                className={`cx-select-opt${active ? ' active' : ''}${opt.muted ? ' muted' : ''}`}
                onClick={() => { onChange(opt.value); setOpen(false); }}
              >
                <span className="cx-select-opt-main">
                  <span>{opt.label}</span>
                  {opt.badge ? (
                    <em className={opt.badgeKind === 'ok' ? 'cx-badge-active' : 'cx-badge-local'}>
                      {opt.badge}
                    </em>
                  ) : null}
                </span>
                {active ? <IconCheck /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export default function SettingsView({ state, store, fullPage = false }) {
  const config = state.config || {};
  const lang = state.lang;
  const providers = store.providerList();
  const profiles = state.profiles || [];

  const [section, setSection] = useState('model');
  const [backend, setBackend] = useState(config.backend === 'dsh' ? 'dsh' : 'builtin');
  const [promptCopied, setPromptCopied] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState(BLANK_FORM);
  const [modelInput, setModelInput] = useState('');
  const [discovered, setDiscovered] = useState([]);
  const [toolRounds, setToolRounds] = useState(Number(config.toolRounds) || 40);
  const [streaming, setStreaming] = useState(config.streaming !== false);
  const [autoContext, setAutoContext] = useState(config.autoContext !== false);
  const [approvalMode, setApprovalMode] = useState(
    config.approvalMode === 'turbo' || config.confirmRisky === false
      ? 'turbo'
      : config.approvalMode === 'auto'
        ? 'auto'
        : 'review'
  );
  const [systemPrompt, setSystemPrompt] = useState(config.systemPrompt || '');

  const [dshUrl, setDshUrl] = useState(config.dshUrl || 'http://127.0.0.1:7356');
  const [dshToken, setDshToken] = useState('');
  const [dshProvider, setDshProvider] = useState(config.dshProvider || '');
  const [dshModel, setDshModel] = useState(config.dshModel || '');
  const [dshProviders, setDshProviders] = useState([]);

  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const copyTimer = useRef(null);
  const importRef = useRef(null);

  const handleExport = async () => {
    setBusy(true);
    try {
      const payload = await store.exportData();
      if (!payload) {
        store.notify(store.tr('toast.exportFailed', { error: '' }), 'error');
        return;
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      const name = `cortexa-backup-${stamp}.json`;
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      store.notify(store.tr('toast.exportDone', { name }));
    } catch (error) {
      store.notify(store.tr('toast.exportFailed', { error: (error && error.message) || String(error) }), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async event => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (!confirm(t(lang, 'settings.data.confirmImport'))) return;
    setBusy(true);
    try {
      const payload = JSON.parse(await file.text());
      const reply = await store.importData(payload);
      if (!reply || !reply.ok) {
        store.notify(store.tr('toast.importFailed', { error: (reply && reply.error) || '' }), 'error');
      }
    } catch (error) {
      store.notify(store.tr('toast.importFailed', { error: (error && error.message) || String(error) }), 'error');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => () => clearTimeout(copyTimer.current), []);

  useEffect(() => {
    if (!state.config) return;
    setBackend(state.config.backend === 'dsh' ? 'dsh' : 'builtin');
  }, [state.config && state.config.backend]);
  useEffect(() => {
    if (!state.config) return;
    setToolRounds(Number(state.config.toolRounds) || 40);
  }, [state.config && state.config.toolRounds]);
  useEffect(() => {
    if (!state.config) return;
    setStreaming(state.config.streaming !== false);
  }, [state.config && state.config.streaming]);
  useEffect(() => {
    if (!state.config) return;
    setAutoContext(state.config.autoContext !== false);
  }, [state.config && state.config.autoContext]);
  useEffect(() => {
    if (!state.config) return;
    const mode = state.config.approvalMode === 'turbo' || state.config.confirmRisky === false
      ? 'turbo'
      : state.config.approvalMode === 'auto'
        ? 'auto'
        : 'review';
    setApprovalMode(mode);
  }, [state.config && state.config.approvalMode, state.config && state.config.confirmRisky]);
  useEffect(() => {
    if (!state.config) return;
    setSystemPrompt(state.config.systemPrompt || '');
  }, [state.config && state.config.systemPrompt]);
  useEffect(() => {
    if (!state.config) return;
    setDshUrl(state.config.dshUrl || 'http://127.0.0.1:7356');
  }, [state.config && state.config.dshUrl]);
  useEffect(() => {
    if (!state.config) return;
    setDshProvider(state.config.dshProvider || '');
  }, [state.config && state.config.dshProvider]);
  useEffect(() => {
    if (!state.config) return;
    setDshModel(state.config.dshModel || '');
  }, [state.config && state.config.dshModel]);

  const setField = (key, value) => setForm(prev => ({ ...prev, [key]: value }));

  const onProviderChange = id => {
    const preset = providers.find(item => item.id === id);
    setDiscovered([]);
    setModelInput('');
    const presetModels = preset && Array.isArray(preset.models) && preset.models.length
      ? [preset.model || preset.models[0]]
      : (preset && preset.model ? [preset.model] : []);
    setForm(prev => ({
      ...prev,
      provider: id,
      name: prev.id ? prev.name : (preset ? providerLabel(lang, preset) : prev.name),
      baseUrl: preset && preset.baseUrl ? preset.baseUrl : prev.baseUrl,
      model: presetModels[0] || '',
      models: presetModels
    }));
  };

  const addDraftModels = () => {
    const added = parseModelInput(modelInput);
    if (!added.length) return;
    setForm(prev => {
      const nextModels = mergeModels(prev.models, added);
      return {
        ...prev,
        models: nextModels,
        model: prev.model && nextModels.includes(prev.model) ? prev.model : (nextModels[0] || '')
      };
    });
    setModelInput('');
  };

  const toggleModelSelection = modelId => {
    const id = String(modelId || '').trim();
    if (!id) return;
    setForm(prev => {
      const exists = prev.models.includes(id);
      const nextModels = exists
        ? prev.models.filter(m => m !== id)
        : [...prev.models, id];
      const nextDefault = nextModels.includes(prev.model) ? prev.model : (nextModels[0] || '');
      return { ...prev, models: nextModels, model: nextDefault };
    });
  };

  const removeModelSelection = modelId => {
    setForm(prev => {
      const nextModels = prev.models.filter(m => m !== modelId);
      const nextDefault = nextModels.includes(prev.model) ? prev.model : (nextModels[0] || '');
      return { ...prev, models: nextModels, model: nextDefault };
    });
  };

  const openNewEditor = () => {
    setForm(BLANK_FORM());
    setModelInput('');
    setDiscovered([]);
    setNote(null);
    setEditorOpen(true);
  };

  const startEdit = item => {
    const list = mergeModels(item.models, item.model ? [item.model] : []);
    setForm({
      id: item.id,
      name: item.name || '',
      provider: item.provider || 'custom',
      baseUrl: item.baseUrl || '',
      apiKey: '',
      hasKey: Boolean(item.hasKey),
      keyHint: item.keyHint || '',
      model: item.model || list[0] || '',
      models: list,
      temperature: String(item.temperature ?? 0.3),
      maxTokens: String(item.maxTokens || 4096)
    });
    setModelInput('');
    setDiscovered([]);
    setNote(null);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setForm(BLANK_FORM());
    setModelInput('');
    setDiscovered([]);
    setNote(null);
  };

  const resolveFormModels = () => {
    const merged = mergeModels(form.models, parseModelInput(modelInput));
    const primary = (form.model && merged.includes(form.model)) ? form.model : (merged[0] || '');
    return { models: merged, primary };
  };

  const onSaveProfile = async activate => {
    const { models: mergedModels, primary } = resolveFormModels();
    if (!form.baseUrl.trim() || !primary) {
      setNote({ kind: 'err', text: t(lang, 'note.fillUrlModel') });
      return;
    }
    setBusy(true);
    setNote(null);
    const preset = providers.find(item => item.id === form.provider);
    const fallbackName = mergedModels.length > 1 && preset ? providerLabel(lang, preset) : primary;
    const res = await store.saveProfile({
      id: form.id || undefined,
      name: form.name.trim() || fallbackName,
      provider: form.provider,
      baseUrl: form.baseUrl.trim(),
      apiKey: form.apiKey.trim(),
      model: primary,
      models: mergedModels,
      temperature: Number(form.temperature),
      maxTokens: Number(form.maxTokens) || 4096,
      activate
    });
    setBusy(false);
    if (res && res.ok) {
      store.notify(t(lang, form.id ? 'toast.profileUpdated' : 'toast.profileAdded'));
      closeEditor();
    }
  };

  const onTestProfile = async () => {
    const { primary } = resolveFormModels();
    if (!form.baseUrl.trim() || !primary) {
      setNote({ kind: 'err', text: t(lang, 'note.fillUrlModel') });
      return;
    }
    setBusy(true);
    setNote({ kind: '', text: t(lang, 'note.testing') });
    const res = await store.testConnection({
      backend: 'builtin',
      profileId: form.id || undefined,
      baseUrl: form.baseUrl.trim(),
      apiKey: form.apiKey.trim(),
      model: primary
    });
    setBusy(false);
    if (res && res.ok) setNote({ kind: 'ok', text: t(lang, 'note.connOk', { model: res.model || primary }) });
    else setNote({ kind: 'err', text: (res && res.error) || t(lang, 'note.connErr') });
  };

  const onFetchModels = async () => {
    if (!form.baseUrl.trim()) {
      setNote({ kind: 'err', text: t(lang, 'note.fillUrl') });
      return;
    }
    setBusy(true);
    setNote({ kind: '', text: t(lang, 'note.fetching') });
    const res = await store.fetchModels({
      profileId: form.id || undefined,
      baseUrl: form.baseUrl.trim(),
      apiKey: form.apiKey.trim()
    });
    setBusy(false);
    if (res && res.ok && Array.isArray(res.models) && res.models.length) {
      setDiscovered(res.models);
      setForm(prev => {
        if (prev.models.length) return prev;
        return { ...prev, model: res.models[0], models: [res.models[0]] };
      });
      setNote({ kind: 'ok', text: t(lang, 'note.fetched', { count: res.models.length }) });
    } else {
      setDiscovered([]);
      setNote({ kind: 'err', text: (res && res.error) || t(lang, 'note.fetchEmpty') });
    }
  };

  const commitRounds = async next => {
    const prev = Number(config.toolRounds) || 40;
    const clamped = Math.max(5, Math.min(200, Number(next) || 40));
    setToolRounds(clamped);
    const ok = await store.patchConfig({ toolRounds: clamped });
    if (ok) store.notify(t(lang, 'toast.roundsSet', { count: clamped }));
    else setToolRounds(prev);
  };

  const toggleStreaming = async checked => {
    setStreaming(checked);
    const ok = await store.patchConfig({ streaming: checked });
    if (ok) store.notify(t(lang, checked ? 'toast.streamingOn' : 'toast.streamingOff'));
    else setStreaming(!checked);
  };

  const toggleAutoContext = async checked => {
    setAutoContext(checked);
    const ok = await store.patchConfig({ autoContext: checked });
    if (ok) store.notify(t(lang, checked ? 'toast.contextOn' : 'toast.contextOff'));
    else setAutoContext(!checked);
  };

  const selectApprovalMode = async mode => {
    const prev = approvalMode;
    setApprovalMode(mode);
    const ok = await store.patchConfig({ approvalMode: mode, confirmRisky: mode !== 'turbo' });
    if (ok) store.notify(t(lang, 'toast.permSet', { mode: t(lang, `perm.${mode}`) }));
    else setApprovalMode(prev);
  };

  const onSavePrompt = async () => {
    setBusy(true);
    const ok = await store.patchConfig({ systemPrompt: systemPrompt.trim() });
    setBusy(false);
    if (ok) store.notify(t(lang, 'toast.promptSaved'));
  };

  const bridgePrompt = buildBridgePrompt(lang);

  const onCopyBridgePrompt = async () => {
    const ok = await copyText(bridgePrompt);
    if (!ok) {
      store.notify(t(lang, 'toast.copyFailed'), 'error');
      return;
    }
    setPromptCopied(true);
    store.notify(t(lang, 'settings.bridge.promptCopied'));
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setPromptCopied(false), 1800);
  };

  const onSaveDsh = async () => {
    setBusy(true);
    setNote(null);
    const ok = await store.patchConfig({
      backend: 'dsh',
      dshUrl: dshUrl.trim() || 'http://127.0.0.1:7356',
      dshToken: dshToken.trim(),
      dshProvider: dshProvider.trim(),
      dshModel: dshModel.trim(),
      autoContext
    });
    setBusy(false);
    if (ok) {
      setDshToken('');
      setNote({ kind: 'ok', text: t(lang, 'note.bridgeSaved') });
      store.notify(t(lang, 'toast.bridgeEnabled'));
    }
  };

  const onTestDsh = async () => {
    setBusy(true);
    setNote({ kind: '', text: t(lang, 'note.bridgeTesting') });
    const res = await store.testConnection({
      backend: 'dsh',
      dshUrl: dshUrl.trim() || 'http://127.0.0.1:7356',
      dshToken: dshToken.trim()
    });
    setBusy(false);
    if (res && res.ok) setNote({ kind: 'ok', text: t(lang, 'note.bridgeOk', { tools: res.tools || 0 }) });
    else setNote({ kind: 'err', text: (res && res.error) || t(lang, 'note.bridgeErr') });
  };

  const onFetchDshModels = async () => {
    setBusy(true);
    const res = await store.listDshModels({
      backend: 'dsh',
      dshUrl: dshUrl.trim() || 'http://127.0.0.1:7356',
      dshToken: dshToken.trim()
    });
    setBusy(false);
    if (res && res.ok && Array.isArray(res.providers)) {
      const visible = visibleBridgeProviders(res.providers);
      setDshProviders(visible);
      const currentOk = visible.find(p => p.id === dshProvider);
      if (!currentOk) {
        const first = visible[0];
        setDshProvider(first ? first.id : '');
        // 不自动选模型：桥接里的模型 id 是 CLI 的硬编码常量，用户装的版本可能根本没有
        setDshModel('');
      }
      if (visible.length) {
        setNote({ kind: 'ok', text: t(lang, 'note.providersLoaded', { count: visible.length }) });
      } else {
        setNote({ kind: 'err', text: t(lang, 'settings.bridge.empty') });
      }
    } else {
      setDshProviders([]);
      setNote({ kind: 'err', text: (res && res.error) || t(lang, 'note.readErr') });
    }
  };

  // 桥接侧探测结果有缓存，手动「重新检测」才能立刻拿到最新的后端列表
  const onRefreshDsh = async () => {
    setBusy(true);
    setNote({ kind: '', text: t(lang, 'note.bridgeRefreshing') });
    const res = await store.refreshBridge({
      backend: 'dsh',
      dshUrl: dshUrl.trim() || 'http://127.0.0.1:7356',
      dshToken: dshToken.trim()
    });
    setBusy(false);
    if (res && res.ok && Array.isArray(res.providers)) {
      const visible = visibleBridgeProviders(res.providers);
      setDshProviders(visible);
      if (dshProvider && !visible.some(p => p.id === dshProvider)) {
        setDshProvider(visible[0] ? visible[0].id : '');
        setDshModel('');
      }
      if (visible.length) {
        setNote({ kind: 'ok', text: t(lang, 'note.bridgeRefreshed', { count: visible.length }) });
        store.notify(t(lang, 'toast.bridgeRefreshed', { count: visible.length }));
      } else {
        setNote({ kind: 'err', text: t(lang, 'settings.bridge.empty') });
      }
      return;
    }
    setDshProviders([]);
    setNote({ kind: 'err', text: (res && res.error) || t(lang, 'note.bridgeRefreshErr') });
  };

  useEffect(() => {
    if (backend !== 'dsh' || !config.dshUrl) return undefined;
    let alive = true;
    store.listDshModels({ backend: 'dsh', dshUrl: config.dshUrl }).then(res => {
      if (!alive) return;
      if (res && res.ok && Array.isArray(res.providers)) {
        const visible = visibleBridgeProviders(res.providers);
        setDshProviders(visible);
        if (dshProvider && !visible.some(p => p.id === dshProvider)) {
          const first = visible[0];
          setDshProvider(first ? first.id : '');
          setDshModel('');
        }
      }
    }).catch(() => {});
    return () => { alive = false; };
  }, [backend, config.dshUrl, store]);

  const providerOptions = providers.map(p => ({
    value: p.id,
    label: providerLabel(lang, p),
    badge: p.local ? t(lang, 'composer.menu.local') : ''
  }));

  const selectedDshProvider = dshProviders.find(p => p.id === dshProvider);
  const dshProviderOptions = [
    { value: '', label: t(lang, 'settings.bridge.auto') },
    ...dshProviders.map(p => ({
      value: p.id,
      label: p.name || p.id,
      badge: t(lang, 'settings.bridge.ready'),
      badgeKind: 'ok'
    }))
  ];
  const dshModelOptions = [
    { value: '', label: t(lang, 'settings.bridge.default') },
    ...(selectedDshProvider ? selectedDshProvider.models || [] : []).map(m => ({ value: m.id, label: m.name || m.id }))
  ];

  const version = appVersion();

  const show = id => !fullPage || section === id;
  const activeMeta = SECTION_IDS.find(s => s.id === section) || SECTION_IDS[0];
  const showEditor = editorOpen || profiles.length === 0;

  const content = (
    <>
      {show('model') ? (
        <>
          <section className="cx-group">
            <div className="cx-group-label">{t(lang, 'settings.backend')}</div>
            <div className="cx-seg">
              <button
                type="button"
                className={backend === 'builtin' ? 'on' : ''}
                onClick={() => { setBackend('builtin'); store.patchConfig({ backend: 'builtin' }); }}
              >
                {t(lang, 'settings.backend.builtin')}
              </button>
              <button
                type="button"
                className={backend === 'dsh' ? 'on' : ''}
                onClick={() => setBackend('dsh')}
              >
                {t(lang, 'settings.backend.bridge')}
              </button>
            </div>
          </section>

          {backend === 'builtin' ? (
            <>
              <section className="cx-group">
                <div className="cx-group-head">
                  <div className="cx-group-label">{t(lang, 'settings.profiles.title', { count: profiles.length })}</div>
                  <button type="button" className="cx-btn sm" onClick={openNewEditor}>
                    <IconPlus />
                    <span>{t(lang, 'settings.profiles.add')}</span>
                  </button>
                </div>
                <div className="cx-profile-list">
                  {profiles.map(item => {
                    const isActive = item.id === state.activeProfileId && config.backend !== 'dsh';
                    const itemModels = mergeModels(item.models, item.model ? [item.model] : []);
                    return (
                      <div key={item.id} className={`cx-profile-card${isActive ? ' active' : ''}`}>
                        <div className="cx-profile-main">
                          <div className="cx-profile-title">
                            <span>{item.name}</span>
                            {item.local ? <em className="cx-badge-local">{t(lang, 'composer.menu.local')}</em> : null}
                            {itemModels.length > 1 ? <em className="cx-badge-local">{t(lang, 'settings.profiles.modelsCount', { count: itemModels.length })}</em> : null}
                            {isActive ? <em className="cx-badge-active">{t(lang, 'settings.profiles.active')}</em> : null}
                          </div>
                          <div className="cx-profile-sub">
                            {itemModels.length <= 1 && item.model ? <span>{item.model}</span> : null}
                            {itemModels.length <= 1 && item.model && item.baseUrl ? <span>·</span> : null}
                            {item.baseUrl ? <span>{item.baseUrl}</span> : null}
                          </div>
                          {itemModels.length > 1 ? (
                            <div className="cx-profile-models">
                              {itemModels.map(m => {
                                const modelActive = isActive && (config.model || item.model) === m;
                                return (
                                  <button
                                    key={m}
                                    type="button"
                                    className={`cx-model-chip${modelActive ? ' on' : ''}`}
                                    onClick={() => store.activateProfile(item.id, m)}
                                  >
                                    {modelActive ? <IconCheck /> : null}
                                    <span>{m}</span>
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                        <div className="cx-profile-actions">
                          {!isActive ? (
                            <button type="button" className="cx-btn sm primary" onClick={() => store.activateProfile(item.id)}>
                              {t(lang, 'settings.profiles.use')}
                            </button>
                          ) : null}
                          <button type="button" className="cx-btn sm" onClick={() => startEdit(item)}>
                            {t(lang, 'settings.profiles.edit')}
                          </button>
                          <button
                            type="button"
                            className="cx-icon-btn"
                            title={t(lang, 'settings.profiles.delete')}
                            onClick={() => {
                              if (confirm(t(lang, 'settings.profiles.confirmDelete', { name: item.name }))) store.deleteProfile(item.id);
                            }}
                          >
                            <IconTrash />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {showEditor ? (
                <section className="cx-group">
                  <div className="cx-group-label">
                    {form.id ? t(lang, 'settings.editor.edit', { name: form.name || form.model }) : t(lang, 'settings.editor.add')}
                  </div>
                  <div className="cx-card">
                    <div className="cx-field-row">
                      <div className="cx-field">
                        <label>{t(lang, 'settings.editor.provider')}</label>
                        <CxSelect
                          value={form.provider}
                          options={providerOptions}
                          onChange={onProviderChange}
                          placeholder={t(lang, 'settings.editor.selectPh')}
                        />
                      </div>
                      <div className="cx-field">
                        <label htmlFor="cx-name">{t(lang, 'settings.editor.name')}</label>
                        <input
                          id="cx-name"
                          type="text"
                          value={form.name}
                          placeholder={t(lang, 'settings.editor.namePh')}
                          onChange={e => setField('name', e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="cx-field">
                      <label htmlFor="cx-baseurl">{t(lang, 'settings.editor.baseUrl')}</label>
                      <input
                        id="cx-baseurl"
                        type="text"
                        value={form.baseUrl}
                        placeholder="http://127.0.0.1:11434/v1"
                        onChange={e => setField('baseUrl', e.target.value)}
                      />
                    </div>

                    <div className="cx-field">
                      <label htmlFor="cx-model">{t(lang, 'settings.editor.models')}</label>
                      {form.models.length ? (
                        <div className="cx-selected-models">
                          {form.models.map(m => {
                            const isDefault = form.model === m;
                            return (
                              <span key={m} className={`cx-model-tag${isDefault ? ' on' : ''}`}>
                                <button
                                  type="button"
                                  className="cx-model-tag-name"
                                  onClick={() => setField('model', m)}
                                  title={t(lang, 'settings.editor.defaultTag')}
                                >
                                  <span>{m}</span>
                                  {isDefault && form.models.length > 1 ? <em>{t(lang, 'settings.editor.defaultTag')}</em> : null}
                                </button>
                                <button
                                  type="button"
                                  className="cx-model-tag-rm"
                                  onClick={() => removeModelSelection(m)}
                                  aria-label={m}
                                >
                                  <IconClose />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      ) : null}
                      <div className="cx-input-inline">
                        <input
                          id="cx-model"
                          type="text"
                          value={modelInput}
                          placeholder={t(lang, 'settings.editor.modelInputPh')}
                          onChange={e => setModelInput(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addDraftModels();
                            }
                          }}
                        />
                        <button type="button" className="cx-btn sm" onClick={addDraftModels} disabled={busy || !modelInput.trim()}>
                          <IconPlus />
                          <span>{t(lang, 'settings.editor.modelAdd')}</span>
                        </button>
                        <button type="button" className="cx-btn sm" onClick={onFetchModels} disabled={busy}>
                          {t(lang, 'settings.editor.fetch')}
                        </button>
                      </div>
                      <span className="cx-field-hint">{t(lang, 'settings.editor.modelsHint')}</span>
                      {(() => {
                        const preset = providers.find(p => p.id === form.provider);
                        const presetList = preset && Array.isArray(preset.models) ? preset.models : [];
                        const showList = discovered.length ? discovered.slice(0, 32) : presetList;
                        if (!showList.length) return null;
                        return (
                          <div className="cx-model-pool">
                            <span className="cx-model-pool-label">
                              {t(lang, discovered.length ? 'settings.editor.fetchedModels' : 'settings.editor.presetModels')}
                            </span>
                            <div className="cx-model-chips">
                              {showList.map(m => {
                                const selected = form.models.includes(m);
                                return (
                                  <button
                                    key={m}
                                    type="button"
                                    className={`cx-model-chip${selected ? ' on' : ''}`}
                                    onClick={() => toggleModelSelection(m)}
                                  >
                                    {selected ? <IconCheck /> : null}
                                    <span>{m}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="cx-field">
                      <label htmlFor="cx-key">{t(lang, 'settings.editor.apiKey')}</label>
                      <input
                        id="cx-key"
                        type="password"
                        value={form.apiKey}
                        placeholder={form.hasKey ? t(lang, 'settings.editor.keySaved', { hint: form.keyHint }) : t(lang, 'settings.editor.keyLocal')}
                        onChange={e => setField('apiKey', e.target.value)}
                      />
                    </div>

                    <div className="cx-field-row">
                      <div className="cx-field">
                        <label htmlFor="cx-temp">{t(lang, 'settings.editor.temp')}</label>
                        <input id="cx-temp" type="number" step="0.1" min="0" max="2" value={form.temperature} onChange={e => setField('temperature', e.target.value)} />
                      </div>
                      <div className="cx-field">
                        <label htmlFor="cx-tokens">{t(lang, 'settings.editor.maxTokens')}</label>
                        <input id="cx-tokens" type="number" min="256" max="32000" value={form.maxTokens} onChange={e => setField('maxTokens', e.target.value)} />
                      </div>
                    </div>

                    <div className="cx-btn-row">
                      <button type="button" className="cx-btn primary" onClick={() => onSaveProfile(true)} disabled={busy}>
                        {t(lang, form.id ? 'settings.editor.saveUse' : 'settings.editor.addUse')}
                      </button>
                      {!form.id ? (
                        <button type="button" className="cx-btn" onClick={() => onSaveProfile(false)} disabled={busy}>
                          {t(lang, 'settings.editor.addOnly')}
                        </button>
                      ) : null}
                      <button type="button" className="cx-btn" onClick={onTestProfile} disabled={busy}>
                        {t(lang, 'settings.editor.test')}
                      </button>
                      {profiles.length > 0 ? (
                        <button type="button" className="cx-btn" onClick={closeEditor} disabled={busy}>
                          {t(lang, 'settings.editor.cancel')}
                        </button>
                      ) : null}
                    </div>
                    {note ? <div className={`cx-note ${note.kind}`}>{note.text}</div> : null}
                  </div>
                </section>
              ) : null}

              <section className="cx-group">
                <div className="cx-group-label">{t(lang, 'settings.strategy.title')}</div>
                <div className="cx-card">
                  <div className="cx-field">
                    <label>{t(lang, 'settings.strategy.budget')}</label>
                    <div className="cx-step-grid">
                      {STEP_PRESETS.map(preset => (
                        <button
                          key={preset.value}
                          type="button"
                          className={`cx-step-card${toolRounds === preset.value ? ' on' : ''}`}
                          onClick={() => commitRounds(preset.value)}
                        >
                          <b>{t(lang, preset.titleKey)}</b>
                          <span>{t(lang, preset.subKey)}</span>
                        </button>
                      ))}
                    </div>
                    <div className="cx-slider-row">
                      <input
                        type="range"
                        className="cx-range"
                        min="5"
                        max="200"
                        step="5"
                        value={toolRounds}
                        onChange={e => setToolRounds(Number(e.target.value))}
                        onPointerUp={e => commitRounds(e.currentTarget.value)}
                        onKeyUp={e => commitRounds(e.currentTarget.value)}
                      />
                      <span className="cx-step-val">{t(lang, 'settings.strategy.steps', { count: toolRounds })}</span>
                    </div>
                  </div>

                  <div className="cx-divider" />

                  <div className="cx-toggle-row">
                    <div className="cx-toggle-info">
                      <b>{t(lang, 'settings.strategy.streaming')}</b>
                      <span>{t(lang, 'settings.strategy.streamingSub')}</span>
                    </div>
                    <label className="cx-switch">
                      <input type="checkbox" checked={streaming} onChange={e => toggleStreaming(e.target.checked)} />
                      <span className="cx-switch-track" />
                    </label>
                  </div>

                  <div className="cx-toggle-row">
                    <div className="cx-toggle-info">
                      <b>{t(lang, 'settings.strategy.autoContext')}</b>
                      <span>{t(lang, 'settings.strategy.autoContextSub')}</span>
                    </div>
                    <label className="cx-switch">
                      <input type="checkbox" checked={autoContext} onChange={e => toggleAutoContext(e.target.checked)} />
                      <span className="cx-switch-track" />
                    </label>
                  </div>

                  <div className="cx-divider" />

                  <div className="cx-field">
                    <label>{t(lang, 'perm.title')}</label>
                    <div className="cx-seg-3">
                      <button type="button" className={approvalMode === 'review' ? 'on' : ''} onClick={() => selectApprovalMode('review')}>
                        {t(lang, 'perm.review')}
                      </button>
                      <button type="button" className={approvalMode === 'auto' ? 'on' : ''} onClick={() => selectApprovalMode('auto')}>
                        {t(lang, 'perm.auto')}
                      </button>
                      <button type="button" className={approvalMode === 'turbo' ? 'on' : ''} onClick={() => selectApprovalMode('turbo')}>
                        {t(lang, 'perm.turbo')}
                      </button>
                    </div>
                    <span className="cx-field-hint">{t(lang, `perm.${approvalMode}Desc`)}</span>
                  </div>
                </div>
              </section>
            </>
          ) : (
            <>
              <section className="cx-group">
                <div className="cx-group-label">{t(lang, 'settings.bridge.guideLabel')}</div>
                <div className="cx-card">
                  <p className="cx-bridge-desc">{t(lang, 'settings.bridge.guideDesc')}</p>

                  <div className="cx-btn-row">
                    <a
                      className="cx-btn sm primary"
                      href={BRIDGE_URLS.bridgeZip}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      <IconDownload />
                      <span>{t(lang, 'settings.bridge.downloadZip')}</span>
                    </a>
                    <a
                      className="cx-btn sm"
                      href={BRIDGE_URLS.releases}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      <IconExternal />
                      <span>{t(lang, 'settings.bridge.openReleases')}</span>
                    </a>
                  </div>

                  <div className="cx-prompt-box">
                    <div className="cx-prompt-box-head">
                      <span>{t(lang, 'settings.bridge.promptTitle')}</span>
                      <button
                        type="button"
                        className={`md-code-copy${promptCopied ? ' ok' : ''}`}
                        onClick={onCopyBridgePrompt}
                      >
                        {promptCopied ? <IconCheck /> : <IconCopy />}
                        <span>{promptCopied ? t(lang, 'msg.copied') : t(lang, 'settings.bridge.copyPrompt')}</span>
                      </button>
                    </div>
                    <pre className="cx-prompt-pre">{bridgePrompt}</pre>
                  </div>
                </div>
              </section>

              <section className="cx-group">
                <div className="cx-group-label">{t(lang, 'settings.bridge.connLabel')}</div>
                <div className="cx-card">
                  <div className="cx-field">
                    <label htmlFor="cx-dsh-url">{t(lang, 'settings.bridge.url')}</label>
                    <input
                      id="cx-dsh-url"
                      type="text"
                      value={dshUrl}
                      placeholder="http://127.0.0.1:7356"
                      onChange={e => setDshUrl(e.target.value)}
                    />
                  </div>
                  <div className="cx-field">
                    <label htmlFor="cx-dsh-token">{t(lang, 'settings.bridge.token')}</label>
                    <input
                      id="cx-dsh-token"
                      type="password"
                      value={dshToken}
                      placeholder={
                        config.hasDshToken
                          ? t(lang, 'settings.editor.keySaved', { hint: config.dshTokenHint })
                          : t(lang, 'settings.bridge.tokenPh')
                      }
                      onChange={e => setDshToken(e.target.value)}
                    />
                  </div>
                  {dshProviders.length ? (
                    <div className="cx-field-row">
                      <div className="cx-field">
                        <label>{t(lang, 'settings.bridge.provider')}</label>
                        <CxSelect
                          value={dshProvider}
                          options={dshProviderOptions}
                          onChange={val => { setDshProvider(val); setDshModel(''); }}
                          placeholder={t(lang, 'settings.editor.selectPh')}
                        />
                      </div>
                      <div className="cx-field">
                        <label>{t(lang, 'settings.bridge.model')}</label>
                        <CxSelect
                          value={dshModel}
                          options={dshModelOptions}
                          onChange={setDshModel}
                          placeholder={t(lang, 'settings.editor.selectPh')}
                        />
                      </div>
                    </div>
                  ) : null}
                  <div className="cx-btn-row">
                    <button type="button" className="cx-btn primary" onClick={onSaveDsh} disabled={busy}>
                      {t(lang, 'settings.bridge.saveEnable')}
                    </button>
                    <button type="button" className="cx-btn" onClick={onTestDsh} disabled={busy}>
                      {t(lang, 'settings.editor.test')}
                    </button>
                    <button type="button" className="cx-btn" onClick={onFetchDshModels} disabled={busy}>
                      {t(lang, 'settings.bridge.readModels')}
                    </button>
                    <button type="button" className="cx-btn" onClick={onRefreshDsh} disabled={busy}>
                      {t(lang, 'settings.bridge.refresh')}
                    </button>
                  </div>
                  {note ? <div className={`cx-note ${note.kind}`}>{note.text}</div> : null}
                </div>
              </section>
            </>
          )}
        </>
      ) : null}

      {show('prompt') ? (
        <section className="cx-group">
          <div className="cx-group-label">{t(lang, 'settings.sec.prompt')}</div>
          <div className="cx-card">
            <div className="cx-field">
              <textarea
                rows={fullPage ? 10 : 5}
                value={systemPrompt}
                placeholder={config.defaultSystemPrompt || t(lang, 'settings.prompt.ph')}
                onChange={e => setSystemPrompt(e.target.value)}
              />
              <span className="cx-field-hint">{t(lang, 'settings.prompt.hint')}</span>
            </div>
            <div className="cx-btn-row">
              <button type="button" className="cx-btn primary" onClick={onSavePrompt} disabled={busy}>
                {t(lang, 'settings.prompt.save')}
              </button>
              {systemPrompt ? (
                <button type="button" className="cx-btn" onClick={() => setSystemPrompt('')}>
                  {t(lang, 'settings.prompt.reset')}
                </button>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {show('appearance') ? (
        <section className="cx-group">
          <div className="cx-group-label">{t(lang, 'settings.sec.appearance')}</div>
          <div className="cx-card">
            <div className="cx-field">
              <label>{t(lang, 'settings.appearance.lang')}</label>
              <div className="cx-seg-3">
                <button type="button" className={state.lang === 'auto' ? 'on' : ''} onClick={() => store.setLang('auto')}>
                  {t(lang, 'settings.appearance.langAuto')}
                </button>
                <button type="button" className={state.lang === 'zh' ? 'on' : ''} onClick={() => store.setLang('zh')}>
                  {t(lang, 'settings.appearance.langZh')}
                </button>
                <button type="button" className={state.lang === 'en' ? 'on' : ''} onClick={() => store.setLang('en')}>
                  {t(lang, 'settings.appearance.langEn')}
                </button>
              </div>
            </div>
            <div className="cx-field">
              <label>{t(lang, 'settings.appearance.theme')}</label>
              <div className="cx-seg-3">
                <button type="button" className={state.theme === 'auto' ? 'on' : ''} onClick={() => store.setTheme('auto')}>
                  {t(lang, 'settings.appearance.themeAuto')}
                </button>
                <button type="button" className={state.theme === 'dark' ? 'on' : ''} onClick={() => store.setTheme('dark')}>
                  {t(lang, 'settings.appearance.themeDark')}
                </button>
                <button type="button" className={state.theme === 'light' ? 'on' : ''} onClick={() => store.setTheme('light')}>
                  {t(lang, 'settings.appearance.themeLight')}
                </button>
              </div>
            </div>
            <div className="cx-field">
              <label>{t(lang, 'settings.appearance.collapse')}</label>
              <div className="cx-seg-3">
                <button type="button" className={state.collapse === 'auto' ? 'on' : ''} onClick={() => store.setCollapse('auto')}>
                  {t(lang, 'settings.appearance.collapseAuto')}
                </button>
                <button type="button" className={state.collapse === 'all' ? 'on' : ''} onClick={() => store.setCollapse('all')}>
                  {t(lang, 'settings.appearance.collapseAll')}
                </button>
                <button type="button" className={state.collapse === 'none' ? 'on' : ''} onClick={() => store.setCollapse('none')}>
                  {t(lang, 'settings.appearance.collapseNone')}
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {show('data') ? (
        <section className="cx-group">
          <div className="cx-group-label">{t(lang, 'settings.data.label')}</div>
          <div className="cx-card">
            <div className="cx-toggle-row">
              <div className="cx-toggle-info">
                <b>{t(lang, 'settings.data.backupTitle')}</b>
                <span>{t(lang, 'settings.data.backupSub')}</span>
              </div>
              <div className="cx-btn-group">
                <button
                  type="button"
                  className="cx-btn sm"
                  onClick={handleExport}
                  disabled={busy}
                >
                  {t(lang, 'settings.data.exportBtn')}
                </button>
                <button
                  type="button"
                  className="cx-btn sm"
                  onClick={() => importRef.current && importRef.current.click()}
                  disabled={busy}
                >
                  {t(lang, 'settings.data.importBtn')}
                </button>
              </div>
            </div>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              className="cx-file-input"
              onChange={handleImport}
            />
            <div className="cx-field-hint" style={{ paddingTop: 8 }}>
              {t(lang, 'settings.data.secretHint')}
            </div>
            <div className="cx-toggle-row" style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <div className="cx-toggle-info">
                <b>{t(lang, 'settings.data.clearTitle')}</b>
                <span>{t(lang, 'settings.data.clearSub')}</span>
              </div>
              <button
                type="button"
                className="cx-btn sm danger"
                onClick={() => {
                  if (confirm(t(lang, 'settings.data.confirmClear'))) store.clearAllSessions();
                }}
              >
                {t(lang, 'settings.data.clearBtn')}
              </button>
            </div>
            <div className="cx-field-hint" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              {t(lang, 'settings.data.about', { version })}
            </div>
          </div>
        </section>
      ) : null}
    </>
  );

  if (fullPage) {
    return (
      <div className="cx-settings-page">
        <div className="cx-settings-shell">
          <aside className="cx-settings-rail">
            <div className="cx-settings-brand">
              <img src={LOGO_URL} alt="Cortexa" className="cx-brand-logo" draggable={false} />
              <div>
                <div className="cx-settings-brand-name">Cortexa</div>
                <div className="cx-settings-brand-sub">{t(lang, 'settings.sub', { version })}</div>
              </div>
            </div>
            <nav className="cx-settings-nav">
              {SECTION_IDS.map(item => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`cx-settings-nav-item${section === item.id ? ' active' : ''}`}
                    onClick={() => { setSection(item.id); setNote(null); }}
                  >
                    <Icon />
                    <span>{t(lang, item.labelKey)}</span>
                  </button>
                );
              })}
            </nav>
            <div className="cx-settings-rail-foot">
              <span className="cx-dot" data-state="ok" />
              <span>{t(lang, 'settings.synced')}</span>
            </div>
          </aside>
          <main className="cx-settings-main">
            <div className="cx-settings-container" key={section}>
              <div className="cx-settings-page-head">
                <h1>{t(lang, activeMeta.labelKey)}</h1>
                <p>{t(lang, activeMeta.descKey)}</p>
              </div>
              <div className="cx-settings-stack">{content}</div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="cx-settings">
      <header className="cx-settings-head">
        <button type="button" className="cx-icon-btn" onClick={() => store.setView('chat')} title={t(lang, 'settings.back')}>
          <IconBack />
        </button>
        <div className="cx-settings-title">{t(lang, 'settings.title')}</div>
      </header>
      <div className="cx-settings-body">{content}</div>
    </div>
  );
}
