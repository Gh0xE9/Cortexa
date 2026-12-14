import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { prefersReducedMotion, timeAgo } from './util.js';
import { t } from './i18n.js';
import Header from './components/Header.jsx';
import Composer from './components/Composer.jsx';
import MessageItem from './components/MessageItem.jsx';
import SessionPanel from './components/SessionPanel.jsx';
import SettingsView from './components/SettingsView.jsx';
import {
  IconArrowDown,
  IconArrowUpRight,
  IconCamera,
  IconCursor,
  IconFileText,
  IconTable
} from './components/icons.jsx';

const LOGO_URL = chrome.runtime.getURL('icons/icon128.png');

const BENTO_KEYS = [
  { id: 'summary', icon: IconFileText },
  { id: 'extract', icon: IconTable },
  { id: 'act', icon: IconCursor },
  { id: 'vision', icon: IconCamera }
];

function Empty({ state, store }) {
  const ready = store.ready();
  const lang = state.lang;
  const host = state.host || t(lang, 'empty.desc.fallbackHost');
  return (
    <div className="cx-empty">
      <div className="cx-empty-mark">
        <img src={LOGO_URL} alt="Cortexa" draggable={false} />
      </div>
      <h2 className="cx-empty-title">
        {t(lang, ready ? 'empty.title.ready' : 'empty.title.setup')}
      </h2>
      <p className="cx-empty-desc">
        {ready
          ? t(lang, 'empty.desc.ready', { host })
          : t(lang, 'empty.desc.setup')}
      </p>
      {ready ? (
        <>
          <div className="cx-bento">
            {BENTO_KEYS.map(item => {
              const Icon = item.icon;
              const promptText = t(lang, `empty.bento.${item.id}.text`);
              return (
                <button
                  key={item.id}
                  type="button"
                  className="cx-prompt-card"
                  onClick={() => store.send(promptText)}
                >
                  <div className="cx-prompt-top">
                    <span className="cx-prompt-tag">
                      <Icon />
                      <span>{t(lang, `empty.bento.${item.id}.tag`)}</span>
                    </span>
                    <span className="cx-prompt-arrow"><IconArrowUpRight /></span>
                  </div>
                  <div className="cx-prompt-text">{promptText}</div>
                </button>
              );
            })}
          </div>
          {state.sessions.length ? (
            <div className="cx-recent">
              <div className="cx-recent-label">{t(lang, 'empty.recent')}</div>
              {state.sessions.slice(0, 3).map(item => (
                <button
                  key={item.id}
                  type="button"
                  className="cx-recent-item"
                  onClick={() => store.openSession(item.id)}
                >
                  <span>{item.preview || t(lang, 'empty.emptySession')}</span>
                  <em>{timeAgo(item.updatedAt, lang)}</em>
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <button type="button" className="cx-btn primary" onClick={() => store.openSettingsTab()}>
          {t(lang, 'empty.openSettings')}
        </button>
      )}
    </div>
  );
}

export default function App({ store, settingsPage = false }) {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const logRef = useRef(null);
  const stick = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const [draft, setDraft] = useState(null);
  const lang = state.lang;

  const handleEdit = useCallback(text => {
    setDraft({ id: Date.now(), text });
  }, []);

  const clearDraft = useCallback(() => {
    setDraft(null);
  }, []);

  const handleCopy = useCallback(text => store.copy(text), [store]);
  const handleRetry = useCallback(() => store.retry(), [store]);
  const sessionId = state.session ? state.session.id : '';

  useEffect(() => {
    stick.current = true;
    setShowJump(false);
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [sessionId]);

  useEffect(() => {
    const node = logRef.current;
    if (node && stick.current) {
      node.scrollTop = node.scrollHeight;
      setShowJump(false);
    }
  }, [state.messages, state.streaming, state.view, state.confirms]);

  useEffect(() => {
    const node = logRef.current;
    if (!node || typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(() => {
      if (stick.current) node.scrollTop = node.scrollHeight;
    });
    for (const child of Array.from(node.children)) observer.observe(child);
    observer.observe(node);
    return () => observer.disconnect();
  }, [state.messages.length, state.view]);

  const jumpBottom = () => {
    const node = logRef.current;
    if (!node) return;
    stick.current = true;
    node.scrollTo({ top: node.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    setShowJump(false);
  };

  return (
    <div className="cx-app">
      {settingsPage || state.view === 'settings' ? (
        <SettingsView state={state} store={store} fullPage={settingsPage} />
      ) : (
        <>
          <Header state={state} store={store} />
          <div className="cx-thread-wrap">
            <div
              className={`cx-thread${!state.messages.length ? ' is-empty' : ''}`}
              ref={logRef}
              onScroll={() => {
                const node = logRef.current;
                if (!node) return;
                const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
                stick.current = nearBottom;
                setShowJump(prev => {
                  const next = !nearBottom && state.messages.length > 0;
                  return prev === next ? prev : next;
                });
              }}
            >
              {state.messages.length ? (
                state.messages.map((message, index) => (
                  <MessageItem
                    key={message.id}
                    message={message}
                    live={state.streaming && index === state.messages.length - 1}
                    isLast={index === state.messages.length - 1}
                    mode={state.collapse || 'auto'}
                    lang={lang}
                    onCopy={handleCopy}
                    onRetry={handleRetry}
                    onEdit={handleEdit}
                  />
                ))
              ) : (
                <Empty state={state} store={store} />
              )}
            </div>
            {showJump ? (
              <button type="button" className="cx-scroll-down" onClick={jumpBottom}>
                <IconArrowDown />
                <span>{t(lang, 'scroll.bottom')}</span>
              </button>
            ) : null}
          </div>
          <Composer state={state} store={store} draft={draft} onDraftConsumed={clearDraft} />
          <SessionPanel state={state} store={store} />
        </>
      )}
      {state.toast ? (
        <div
          key={state.toast.id}
          className="cx-toast"
          data-kind={state.toast.kind}
          role={state.toast.kind === 'error' ? 'alert' : 'status'}
          aria-live={state.toast.kind === 'error' ? 'assertive' : 'polite'}
        >
          {state.toast.message}
        </div>
      ) : null}
    </div>
  );
}
