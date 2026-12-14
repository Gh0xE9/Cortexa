import { useEffect, useRef, useState } from 'react';
import { textOf } from '../store.js';
import { t } from '../i18n.js';
import {
  IconArrowUp,
  IconCaretDown,
  IconClose,
  IconGlobe,
  IconPriority,
  IconQueue,
  IconStop
} from './icons.jsx';

export default function Composer({ state, store, draft, onDraftConsumed }) {
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const [bridgeProviders, setBridgeProviders] = useState([]);
  const inputRef = useRef(null);
  const wrapRef = useRef(null);
  const ready = store.ready();
  const lang = state.lang;
  const config = state.config || {};
  const contextOn = config.autoContext !== false;
  const profiles = state.profiles || [];
  const providers = store.providerList();
  const queue = state.queue || [];
  const hasText = Boolean(text.trim());

  useEffect(() => {
    if (!draft) return;
    setText(draft.text || '');
    onDraftConsumed && onDraftConsumed();
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(
          inputRef.current.value.length,
          inputRef.current.value.length
        );
      }
    });
  }, [draft, onDraftConsumed]);

  useEffect(() => {
    const node = inputRef.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = Math.min(126, node.scrollHeight) + 'px';
  }, [text]);

  useEffect(() => {
    if (!menu) return undefined;
    const onDown = event => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setMenu(false);
    };
    document.addEventListener('mousedown', onDown);
    if (config.dshUrl) {
      store.listDshModels({ backend: 'dsh', dshUrl: config.dshUrl }).then(res => {
        if (res && res.ok && Array.isArray(res.providers)) {
          setBridgeProviders(res.providers.filter(p => p && p.available !== false));
        }
      }).catch(() => {});
    }
    return () => document.removeEventListener('mousedown', onDown);
  }, [menu, config.dshUrl, store]);

  const submitQueueOrSend = () => {
    const value = text.trim();
    if (!value) return;
    if (state.streaming) store.enqueue(value);
    else store.send(value);
    setText('');
  };

  const submitCutIn = () => {
    const value = text.trim();
    if (!value) return;
    store.cutIn(value, true);
    setText('');
  };

  const recallLastUserPrompt = () => {
    const list = state.messages || [];
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (list[i].role === 'user') {
        const last = textOf(list[i].parts).trim();
        if (last) {
          setText(last);
          return;
        }
      }
    }
  };

  const step = state.step;
  const exhausted = state.exhausted && !state.streaming ? state.exhausted : null;
  const activeProfile = profiles.find(p => p.id === state.activeProfileId);
  const modelLabel = !state.configLoaded
    ? t(lang, 'composer.loading')
    : config.backend === 'dsh'
      ? (config.dshModel || config.dshProvider || t(lang, 'composer.bridgeLabel'))
      : (activeProfile ? activeProfile.name : (ready ? config.model : t(lang, 'composer.configureModel')));

  return (
    <div className="cx-foot">
      {queue.length ? (
        <div className="cx-queue-tray" aria-label={t(lang, 'composer.queueAria')}>
          <div className="cx-queue-head">
            <span className="cx-queue-title">
              <span className="cx-dot" data-state="busy" />
              <span>{t(lang, 'composer.queueTitle', { count: queue.length })}</span>
            </span>
            <button type="button" className="cx-link-btn" onClick={() => store.clearQueue()}>
              {t(lang, 'composer.clear')}
            </button>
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
                >
                  <IconClose />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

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
          <span>
            {t(lang, 'composer.exhausted', { budget: exhausted.budget })}
            <button type="button" className="cx-link-btn strong" onClick={() => store.continueRun()}>
              {t(lang, 'composer.continue')}
            </button>
          </span>
        ) : ready ? (
          <span className="cx-hints">
            <kbd className="cx-kbd">Enter</kbd>
            <span>{t(lang, 'composer.hint.send')}</span>
            <kbd className="cx-kbd">Shift+Enter</kbd>
            <span>{t(lang, 'composer.hint.newline')}</span>
          </span>
        ) : (
          <span>
            {t(lang, 'composer.notConfigured')}
            <button type="button" className="cx-link-btn strong" onClick={() => store.openSettingsTab()}>
              {t(lang, 'composer.goSettings')}
            </button>
          </span>
        )}
        {state.streaming ? (
          <span className="cx-hints">
            <kbd className="cx-kbd">Enter</kbd>
            <span>{t(lang, 'composer.hint.queue')}</span>
            <kbd className="cx-kbd">Ctrl+Enter</kbd>
            <span>{t(lang, 'composer.hint.cutIn')}</span>
          </span>
        ) : null}
      </div>

      <div className={`cx-composer${state.streaming ? ' is-streaming' : ''}`} ref={wrapRef}>
        <textarea
          ref={inputRef}
          className="cx-input"
          rows={1}
          value={text}
          placeholder={
            !ready
              ? t(lang, 'composer.placeholder.unready')
              : state.streaming
                ? t(lang, 'composer.placeholder.streaming')
                : t(lang, 'composer.placeholder.idle')
          }
          onChange={event => setText(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Escape') {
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
            if (event.key === 'ArrowUp' && !text && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
              recallLastUserPrompt();
              return;
            }
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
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
              onClick={() => setMenu(v => !v)}
              title={t(lang, 'composer.switchModelTip')}
            >
              <span>{modelLabel}</span>
              <IconCaretDown />
            </button>
            {menu ? (
              <div className="cx-menu" role="menu">
                {profiles.length ? (
                  <>
                    <div className="cx-menu-title">{t(lang, 'composer.menu.configured')}</div>
                    {profiles.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        className={`cx-menu-item${config.backend !== 'dsh' && item.id === state.activeProfileId ? ' active' : ''}`}
                        onClick={() => { store.activateProfile(item.id); setMenu(false); }}
                      >
                        <b>
                          {item.name}
                          {item.local ? <em className="cx-badge-local">{t(lang, 'composer.menu.local')}</em> : null}
                        </b>
                        <span>{item.model}</span>
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    <div className="cx-menu-title">{t(lang, 'composer.menu.presets')}</div>
                    {providers.map(preset => (
                      <button
                        key={preset.id}
                        type="button"
                        role="menuitem"
                        className={`cx-menu-item${config.backend !== 'dsh' && preset.id === config.provider ? ' active' : ''}`}
                        onClick={() => { store.selectProvider(preset.id); setMenu(false); }}
                      >
                        <b>{preset.label || preset.id}</b>
                        <span>{preset.model || t(lang, 'composer.menu.customApi')}</span>
                      </button>
                    ))}
                  </>
                )}
                {config.dshUrl ? (
                  <>
                    <div className="cx-menu-sep" />
                    <div className="cx-menu-title">{t(lang, 'composer.menu.bridge')}</div>
                    <button
                      type="button"
                      role="menuitem"
                      className={`cx-menu-item${config.backend === 'dsh' && !config.dshModel ? ' active' : ''}`}
                      onClick={() => { store.activateBridge('', ''); setMenu(false); }}
                    >
                      <b>{t(lang, 'composer.menu.bridgeDefault')}</b>
                      <span>{config.dshUrl}</span>
                    </button>
                    {bridgeProviders.map(p => (p.models || []).slice(0, 4).map(m => {
                      const active = config.backend === 'dsh' && config.dshProvider === p.id && config.dshModel === m.id;
                      return (
                        <button
                          key={`${p.id}:${m.id}`}
                          type="button"
                          role="menuitem"
                          className={`cx-menu-item${active ? ' active' : ''}`}
                          onClick={() => { store.activateBridge(p.id, m.id); setMenu(false); }}
                        >
                          <b>{m.name || m.id}</b>
                          <span>{p.name || p.id}</span>
                        </button>
                      );
                    }))}
                  </>
                ) : null}
                <div className="cx-menu-sep" />
                <button
                  type="button"
                  className="cx-menu-item"
                  onClick={() => { store.openSettingsTab(); setMenu(false); }}
                >
                  <b>{t(lang, 'composer.menu.manage')}</b>
                  <span>{t(lang, 'composer.menu.manageSub')}</span>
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
          >
            <IconGlobe />
            <span>{contextOn ? (state.host || t(lang, 'composer.context.on')) : t(lang, 'composer.context.off')}</span>
          </button>

          <span className="cx-spacer" />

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
            >
              {state.streaming ? <IconStop /> : <IconArrowUp />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
