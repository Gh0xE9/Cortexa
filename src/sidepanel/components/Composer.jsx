import { useEffect, useRef, useState } from 'react';
import { elementSummary, textOf } from '../store.js';
import { providerLabel, t } from '../i18n.js';
import { visibleBridgeProviders } from '../util.js';
import {
  IconAlert,
  IconArrowUp,
  IconCaretDown,
  IconCheck,
  IconClose,
  IconGlobe,
  IconLock,
  IconPicker,
  IconPriority,
  IconQueue,
  IconShield,
  IconShieldAlert,
  IconStop
} from './icons.jsx';

const PERM_MODES = [
  { id: 'review', labelKey: 'perm.review', descKey: 'perm.reviewDesc', icon: IconLock },
  { id: 'auto', labelKey: 'perm.auto', descKey: 'perm.autoDesc', icon: IconShield },
  { id: 'turbo', labelKey: 'perm.turbo', descKey: 'perm.turboDesc', icon: IconShieldAlert }
];

const bridgeCache = new Map();
const BRIDGE_CACHE_MS = 30000;

function shortArgs(args) {
  try {
    const text = JSON.stringify(args || {}, null, 2);
    return text.length > 600 ? text.slice(0, 600) + '\n…' : text;
  } catch (_) {
    return '';
  }
}

function ConfirmTray({ confirms, lang, store }) {
  if (!confirms.length) return null;
  return (
    <div className="cx-confirm-stack" role="alertdialog" aria-label={t(lang, 'confirm.title')}>
      {confirms.map(item => (
        <div key={item.id} className="cx-confirm">
          <div className="cx-confirm-head">
            <span className="cx-confirm-icon"><IconAlert /></span>
            <span className="cx-confirm-title">{t(lang, 'confirm.title')}</span>
            <code className="cx-confirm-tool">{item.tool}</code>
          </div>
          {item.reason ? <div className="cx-confirm-reason">{item.reason}</div> : null}
          {item.args && Object.keys(item.args).length ? (
            <pre className="cx-confirm-args" aria-label={t(lang, 'confirm.args')}>{shortArgs(item.args)}</pre>
          ) : null}
          <div className="cx-confirm-actions">
            <button type="button" className="cx-btn sm" onClick={() => store.respondConfirm(item.id, false)}>
              {t(lang, 'confirm.deny')}
            </button>
            <button type="button" className="cx-btn sm primary" onClick={() => store.respondConfirm(item.id, true)}>
              {t(lang, 'confirm.allow')}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Composer({ state, store, draft, onDraftConsumed }) {
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const [permMenu, setPermMenu] = useState(false);
  const [bridgeProviders, setBridgeProviders] = useState([]);
  const inputRef = useRef(null);
  const wrapRef = useRef(null);
  const ready = store.ready();
  const lang = state.lang;
  const config = state.config || {};
  const contextOn = config.autoContext !== false;
  const approvalMode = config.approvalMode === 'turbo' || config.confirmRisky === false
    ? 'turbo'
    : config.approvalMode === 'auto'
      ? 'auto'
      : 'review';
  const activePerm = PERM_MODES.find(m => m.id === approvalMode) || PERM_MODES[0];
  const PermIcon = activePerm.icon;
  const profiles = state.profiles || [];
  const providers = store.providerList();
  const queue = state.queue || [];
  const confirms = state.confirms || [];
  const picking = Boolean(state.picking);
  const pickedElement = state.pickedElement || null;
  const hasText = Boolean(text.trim());

  useEffect(() => {
    if (pickedElement && inputRef.current) {
      inputRef.current.focus();
    }
  }, [pickedElement]);

  useEffect(() => {
    if (!draft) return;
    setText(draft.text || '');
    onDraftConsumed && onDraftConsumed();
    requestAnimationFrame(() => {
      const node = inputRef.current;
      if (node) {
        node.focus();
        node.setSelectionRange(node.value.length, node.value.length);
      }
    });
  }, [draft, onDraftConsumed]);

  useEffect(() => {
    const node = inputRef.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = Math.min(140, node.scrollHeight) + 'px';
  }, [text]);

  useEffect(() => {
    if (!menu && !permMenu) return undefined;
    let alive = true;
    const onDown = event => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setMenu(false);
        setPermMenu(false);
      }
    };
    const onKey = event => {
      if (event.key === 'Escape') {
        setMenu(false);
        setPermMenu(false);
        if (inputRef.current) inputRef.current.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);

    if (menu) {
      const url = config.dshUrl;
      if (url) {
        const cached = bridgeCache.get(url);
        if (cached) setBridgeProviders(cached.list);
        if (!cached || Date.now() - cached.at > BRIDGE_CACHE_MS) {
          store.listDshModels({ backend: 'dsh', dshUrl: url }).then(res => {
            const list = res && res.ok ? visibleBridgeProviders(res.providers) : [];
            bridgeCache.set(url, { list, at: Date.now() });
            if (alive) setBridgeProviders(list);
          }).catch(() => {
            if (alive) setBridgeProviders([]);
          });
        }
      } else {
        setBridgeProviders([]);
      }
    }
    return () => {
      alive = false;
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu, permMenu, config.dshUrl, store]);

  const selectPermMode = async mode => {
    setPermMenu(false);
    const ok = await store.patchConfig({ approvalMode: mode, confirmRisky: mode !== 'turbo' });
    if (ok) store.notify(t(lang, 'toast.permSet', { mode: t(lang, `perm.${mode}`) }));
  };

  const submitQueueOrSend = () => {
    const value = text.trim();
    if (!value) return;
    const ok = state.streaming ? store.enqueue(value) : store.send(value);
    if (ok) setText('');
  };

  const submitCutIn = () => {
    const value = text.trim();
    if (!value) return;
    if (store.cutIn(value, true)) setText('');
  };

  const recallLastUserPrompt = () => {
    const list = state.messages || [];
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (list[i].role === 'user') {
        const last = textOf(list[i].parts).trim();
        if (last) {
          setText(last);
          return true;
        }
      }
    }
    return false;
  };

  const step = state.step;
  const exhausted = state.exhausted && !state.streaming ? state.exhausted : null;
  const activeProfile = profiles.find(p => p.id === state.activeProfileId);
  const activeProfileModels = activeProfile && Array.isArray(activeProfile.models) && activeProfile.models.length
    ? activeProfile.models
    : (activeProfile && activeProfile.model ? [activeProfile.model] : []);
  const bridgeLabel = (() => {
    if (!config.dshModel && !config.dshProvider) return t(lang, 'composer.bridgeLabel');
    const p = bridgeProviders.find(item => item.id === config.dshProvider);
    const m = p && p.models.find(item => item.id === config.dshModel);
    return (m && m.name) || config.dshModel || (p && p.name) || config.dshProvider;
  })();
  const modelLabel = !state.configLoaded
    ? t(lang, 'composer.loading')
    : config.backend === 'dsh'
      ? bridgeLabel
      : (activeProfile
        ? (activeProfileModels.length > 1 ? (config.model || activeProfile.model || activeProfile.name) : activeProfile.name)
        : (ready ? config.model : t(lang, 'composer.configureModel')));

  return (
    <div className="cx-foot">
      <ConfirmTray confirms={confirms} lang={lang} store={store} />

      {queue.length ? (
        <div className="cx-queue-tray" aria-label={t(lang, 'composer.queueAria')}>
          <div className="cx-queue-head">
            <span className="cx-queue-title">
              <span className="cx-dot" data-state={state.streaming ? 'busy' : 'idle'} />
              <span>
                {state.streaming
                  ? t(lang, 'composer.queueTitle', { count: queue.length })
                  : t(lang, 'queue.paused', { count: queue.length })}
              </span>
            </span>
            <span className="cx-queue-head-actions">
              {!state.streaming ? (
                <button type="button" className="cx-link-btn strong" onClick={() => store.drainQueue()}>
                  {t(lang, 'queue.sendNext')}
                </button>
              ) : null}
              <button type="button" className="cx-link-btn" onClick={() => store.clearQueue()}>
                {t(lang, 'composer.clear')}
              </button>
            </span>
          </div>
          <div className="cx-queue-list">
            {queue.map((item, idx) => (
              <div key={item.id} className="cx-queue-row">
                <span className="cx-queue-idx">#{idx + 1}</span>
                <span className="cx-queue-text" title={item.text}>{item.text}</span>
                <button
                  type="button"
                  className="cx-cutin-btn"
                  onClick={() => store.cutIn(item.id)}
                  title={t(lang, 'composer.cutInTip')}
                >
                  <IconPriority />
                  <span>{t(lang, 'composer.cutIn')}</span>
                </button>
                <button
                  type="button"
                  className="cx-queue-rm"
                  onClick={() => store.removeQueued(item.id)}
                  title={t(lang, 'composer.removeQueued')}
                  aria-label={t(lang, 'composer.removeQueued')}
                >
                  <IconClose />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {(state.error || state.streaming || exhausted || !ready) ? (
        <div className="cx-status-bar">
          {state.error ? (
            <span className="cx-error-inline" title={state.error}>{state.error}</span>
          ) : state.streaming ? (
            <span className="cx-thinking">
              <span className="cx-spinner" />
              <span className="cx-shimmer-text">
                {step && step.harness
                  ? t(lang, 'composer.thinking.harness')
                  : step
                    ? t(lang, 'composer.thinking.step', { index: step.index, total: step.total })
                    : t(lang, 'composer.thinking.connecting')}
              </span>
            </span>
          ) : exhausted ? (
            <span className="cx-status-text">
              {t(lang, 'composer.exhausted', { budget: exhausted.budget })}
              <button type="button" className="cx-link-btn strong" onClick={() => store.continueRun()}>
                {t(lang, 'composer.continue')}
              </button>
            </span>
          ) : (
            <span className="cx-status-text">
              {t(lang, 'composer.notConfigured')}
              <button type="button" className="cx-link-btn strong" onClick={() => store.openSettingsTab()}>
                {t(lang, 'composer.goSettings')}
              </button>
            </span>
          )}
        </div>
      ) : null}

      <div className={`cx-composer${state.streaming ? ' is-streaming' : ''}${picking ? ' is-picking' : ''}`} ref={wrapRef}>
        {pickedElement ? (
          <div className="cx-picked-row">
            <span className="cx-picked-chip" title={pickedElement.selector || pickedElement.label}>
              <IconPicker />
              <code className="cx-picked-tag">&lt;{pickedElement.tag || 'el'}&gt;</code>
              {elementSummary(pickedElement) ? (
                <span className="cx-picked-label">{elementSummary(pickedElement)}</span>
              ) : null}
              <button
                type="button"
                className="cx-picked-rm"
                onClick={() => store.clearPickedElement()}
                title={t(lang, 'composer.picker.remove')}
                aria-label={t(lang, 'composer.picker.remove')}
              >
                <IconClose />
              </button>
            </span>
          </div>
        ) : null}
        <textarea
          ref={inputRef}
          className="cx-input"
          rows={1}
          value={text}
          aria-label={t(lang, 'composer.placeholder.idle')}
          placeholder={
            !ready
              ? t(lang, 'composer.placeholder.unready')
              : state.streaming
                ? t(lang, 'composer.placeholder.streaming')
                : t(lang, 'composer.placeholder.idle')
          }
          onChange={event => setText(event.target.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === 'Escape') {
              if (picking) {
                event.preventDefault();
                store.stopPicker();
                return;
              }
              if (menu) {
                setMenu(false);
                return;
              }
              if (state.streaming) {
                event.preventDefault();
                store.abort();
              }
              return;
            }
            if (event.key === 'ArrowUp' && !text && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
              if (recallLastUserPrompt()) event.preventDefault();
              return;
            }
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              if (state.streaming && (event.ctrlKey || event.metaKey)) submitCutIn();
              else submitQueueOrSend();
            }
          }}
        />
        <div className="cx-composer-bar">
          <div className="cx-menu-wrap">
            <button
              type="button"
              className="cx-pill"
              onClick={() => { setPermMenu(false); setMenu(v => !v); }}
              title={t(lang, 'composer.switchModelTip')}
              aria-haspopup="menu"
              aria-expanded={menu}
            >
              <span>{modelLabel}</span>
              <IconCaretDown />
            </button>
            {menu ? (
              <div className="cx-menu" role="menu">
                {profiles.length ? (
                  <>
                    <div className="cx-menu-title">{t(lang, 'composer.menu.configured')}</div>
                    {profiles.map(item => {
                      const list = Array.isArray(item.models) && item.models.length
                        ? item.models
                        : (item.model ? [item.model] : []);
                      const profileSelected = config.backend !== 'dsh' && item.id === state.activeProfileId;
                      if (list.length > 1) {
                        return (
                          <div key={item.id} className="cx-menu-group">
                            <div className="cx-menu-group-head">
                              <span>{item.name}</span>
                              {item.local ? <em className="cx-badge-local">{t(lang, 'composer.menu.local')}</em> : null}
                            </div>
                            {list.map(modelId => {
                              const active = profileSelected && (config.model || item.model) === modelId;
                              return (
                                <button
                                  key={`${item.id}:${modelId}`}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={active}
                                  className={`cx-menu-item cx-menu-subitem${active ? ' active' : ''}`}
                                  onClick={() => { store.activateProfile(item.id, modelId); setMenu(false); }}
                                >
                                  <span className="cx-menu-item-main">
                                    <b>{modelId}</b>
                                  </span>
                                  {active ? <span className="cx-menu-check"><IconCheck /></span> : null}
                                </button>
                              );
                            })}
                          </div>
                        );
                      }
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={profileSelected}
                          className={`cx-menu-item${profileSelected ? ' active' : ''}`}
                          onClick={() => { store.activateProfile(item.id, list[0]); setMenu(false); }}
                        >
                          <span className="cx-menu-item-main">
                            <b>
                              {item.name}
                              {item.local ? <em className="cx-badge-local">{t(lang, 'composer.menu.local')}</em> : null}
                            </b>
                            <span>{item.model}</span>
                          </span>
                          {profileSelected ? <span className="cx-menu-check"><IconCheck /></span> : null}
                        </button>
                      );
                    })}
                  </>
                ) : (
                  <>
                    <div className="cx-menu-title">{t(lang, 'composer.menu.presets')}</div>
                    {providers.map(preset => {
                      const active = config.backend !== 'dsh' && preset.id === config.provider;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          className={`cx-menu-item${active ? ' active' : ''}`}
                          onClick={() => { store.selectProvider(preset.id); setMenu(false); }}
                        >
                          <span className="cx-menu-item-main">
                            <b>{providerLabel(lang, preset)}</b>
                            <span>{preset.model || t(lang, 'composer.menu.customApi')}</span>
                          </span>
                          {active ? <span className="cx-menu-check"><IconCheck /></span> : null}
                        </button>
                      );
                    })}
                  </>
                )}
                {config.dshUrl ? (
                  <>
                    <div className="cx-menu-sep" />
                    <div className="cx-menu-title">{t(lang, 'composer.menu.bridge')}</div>
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={config.backend === 'dsh' && !config.dshProvider && !config.dshModel}
                      className={`cx-menu-item${config.backend === 'dsh' && !config.dshProvider && !config.dshModel ? ' active' : ''}`}
                      onClick={() => { store.activateBridge('', ''); setMenu(false); }}
                    >
                      <span className="cx-menu-item-main">
                        <b>{t(lang, 'settings.bridge.auto')}</b>
                        <span>{config.dshUrl}</span>
                      </span>
                      {config.backend === 'dsh' && !config.dshProvider && !config.dshModel ? <span className="cx-menu-check"><IconCheck /></span> : null}
                    </button>
                    {bridgeProviders.map(p => p.models.map(m => {
                      const active = config.backend === 'dsh' && config.dshProvider === p.id && config.dshModel === m.id;
                      return (
                        <button
                          key={`${p.id}:${m.id}`}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          className={`cx-menu-item${active ? ' active' : ''}`}
                          onClick={() => { store.activateBridge(p.id, m.id); setMenu(false); }}
                        >
                          <span className="cx-menu-item-main">
                            <b>{m.name || m.id}</b>
                            <span>{p.name}</span>
                          </span>
                          {active ? <span className="cx-menu-check"><IconCheck /></span> : null}
                        </button>
                      );
                    }))}
                  </>
                ) : null}
                <div className="cx-menu-sep" />
                <button
                  type="button"
                  role="menuitem"
                  className="cx-menu-item"
                  onClick={() => { store.openSettingsTab(); setMenu(false); }}
                >
                  <span className="cx-menu-item-main">
                    <b>{t(lang, 'composer.menu.manage')}</b>
                    <span>{t(lang, 'composer.menu.manageSub')}</span>
                  </span>
                </button>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className={`cx-pill${contextOn ? ' on' : ''}`}
            onClick={() => store.toggleContext()}
            disabled={!state.configLoaded}
            title={contextOn ? t(lang, 'composer.context.tipOn') : t(lang, 'composer.context.tipOff')}
            aria-pressed={contextOn}
          >
            <IconGlobe />
            <span>{contextOn ? (state.host || t(lang, 'composer.context.on')) : t(lang, 'composer.context.off')}</span>
          </button>

          <button
            type="button"
            className={`cx-pill cx-picker-pill${picking ? ' picking' : pickedElement ? ' on' : ''}`}
            onClick={() => store.togglePicker()}
            title={picking ? t(lang, 'composer.picker.tipActive') : t(lang, 'composer.picker.tip')}
            aria-label={t(lang, 'composer.picker.tip')}
            aria-pressed={picking}
          >
            <IconPicker />
            <span className="cx-picker-text">{picking ? t(lang, 'composer.picker.picking') : t(lang, 'composer.picker.label')}</span>
          </button>

          <span className="cx-spacer" />

          <div className="cx-menu-wrap">
            <button
              type="button"
              className={`cx-pill cx-perm-pill${approvalMode === 'turbo' ? ' turbo' : ''}`}
              onClick={() => { setMenu(false); setPermMenu(v => !v); }}
              title={t(lang, 'perm.tip')}
              aria-haspopup="menu"
              aria-expanded={permMenu}
            >
              <PermIcon />
              <span>{t(lang, activePerm.labelKey)}</span>
              <IconCaretDown />
            </button>
            {permMenu ? (
              <div className="cx-menu cx-perm-menu" role="menu">
                <div className="cx-menu-title">{t(lang, 'perm.title')}</div>
                {PERM_MODES.map(item => {
                  const Icon = item.icon;
                  const active = approvalMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      className={`cx-perm-item${active ? ' active' : ''}`}
                      onClick={() => selectPermMode(item.id)}
                    >
                      <span className="cx-perm-icon"><Icon /></span>
                      <span className="cx-perm-body">
                        <b>{t(lang, item.labelKey)}</b>
                        <span>{t(lang, item.descKey)}</span>
                      </span>
                      {active ? <span className="cx-perm-check"><IconCheck /></span> : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {state.streaming && hasText ? (
            <>
              <button
                type="button"
                className="cx-action-pill"
                onClick={submitQueueOrSend}
                title={t(lang, 'composer.btn.queueTip')}
              >
                <IconQueue />
                <span>{t(lang, 'composer.btn.queue')}</span>
              </button>
              <button
                type="button"
                className="cx-action-pill primary"
                onClick={submitCutIn}
                title={t(lang, 'composer.btn.cutInTip')}
              >
                <IconPriority />
                <span>{t(lang, 'composer.cutIn')}</span>
              </button>
              <button
                type="button"
                className="cx-send stop-ghost"
                onClick={() => store.abort()}
                title={t(lang, 'composer.btn.stopTip')}
                aria-label={t(lang, 'composer.btn.stopTip')}
              >
                <IconStop />
              </button>
            </>
          ) : (
            <button
              type="button"
              className="cx-send"
              disabled={!state.streaming && !hasText}
              onClick={() => (state.streaming ? store.abort() : submitQueueOrSend())}
              title={state.streaming ? t(lang, 'composer.btn.stopTip') : t(lang, 'composer.btn.sendTip')}
              aria-label={state.streaming ? t(lang, 'composer.btn.stopTip') : t(lang, 'composer.btn.sendTip')}
            >
              {state.streaming ? <IconStop /> : <IconArrowUp />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
