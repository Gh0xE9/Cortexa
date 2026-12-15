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

const BENTO_KEYS = [
  { id: 'summary', icon: IconFileText },
  { id: 'extract', icon: IconTable },
  { id: 'act', icon: IconCursor },
  { id: 'vision', icon: IconCamera }
];

function CortexaLogoMark() {
  const wrapRef = useRef(null);
  const starRef = useRef(null);

  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    const star = starRef.current;
    if (!star) return undefined;
    let tx = 0;
    let ty = 0;
    let tr = 0;
    let cx = 0;
    let cy = 0;
    let cr = 0;
    let raf = 0;

    const tick = () => {
      cx += (tx - cx) * 0.16;
      cy += (ty - cy) * 0.16;
      cr += (tr - cr) * 0.14;
      star.setAttribute(
        'transform',
        `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) rotate(${cr.toFixed(2)} 75 50)`
      );
      if (Math.abs(tx - cx) > 0.03 || Math.abs(ty - cy) > 0.03 || Math.abs(tr - cr) > 0.03) {
        raf = requestAnimationFrame(tick);
      } else {
        raf = 0;
      }
    };

    const kick = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const onMove = event => {
      const node = wrapRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const ox = rect.left + rect.width * 0.62;
      const oy = rect.top + rect.height * 0.5;
      const dx = event.clientX - ox;
      const dy = event.clientY - oy;
      const dist = Math.hypot(dx, dy);
      if (dist < 1) {
        tx = 0;
        ty = 0;
        tr = 0;
      } else {
        const pull = Math.min(1, dist / 160);
        tx = (dx / dist) * 8.5 * pull;
        ty = (dy / dist) * 8.5 * pull;
        tr = (dx / dist) * 10 * pull;
      }
      kick();
    };

    const onLeave = () => {
      tx = 0;
      ty = 0;
      tr = 0;
      kick();
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    window.addEventListener('blur', onLeave);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('blur', onLeave);
    };
  }, []);

  return (
    <div className="cx-empty-mark" ref={wrapRef} aria-label="Cortexa">
      <svg viewBox="0 0 100 100" className="cx-hero-logo" aria-hidden="true">
        <defs>
          <linearGradient id="cx-c-grad" x1="12%" y1="15%" x2="80%" y2="92%">
            <stop offset="0%" stopColor="#EA4335" />
            <stop offset="32%" stopColor="#F97316" />
            <stop offset="58%" stopColor="#FBBC05" />
            <stop offset="88%" stopColor="#22C55E" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
          <linearGradient id="cx-c-top" x1="18%" y1="42%" x2="78%" y2="8%">
            <stop offset="0%" stopColor="#EA4335" stopOpacity="0" />
            <stop offset="45%" stopColor="#8B5CF6" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#3B82F6" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="cx-star-grad" x1="20%" y1="10%" x2="80%" y2="95%">
            <stop offset="0%" stopColor="#4F7BFF" />
            <stop offset="52%" stopColor="#2B8CFF" />
            <stop offset="100%" stopColor="#22C55E" />
          </linearGradient>
        </defs>
        <path
          d="M 73.6 26.0 A 38 38 0 1 0 73.6 74.0 L 60.4 62.9 A 20.8 20.8 0 1 1 60.4 37.1 Z"
          fill="url(#cx-c-grad)"
        />
        <path
          d="M 73.6 26.0 A 38 38 0 1 0 73.6 74.0 L 60.4 62.9 A 20.8 20.8 0 1 1 60.4 37.1 Z"
          fill="url(#cx-c-top)"
        />
        <g ref={starRef}>
          <path
            d="M 75 31 C 76.2 43.2 81.8 48.8 94 50 C 81.8 51.2 76.2 56.8 75 69 C 73.8 56.8 68.2 51.2 56 50 C 68.2 48.8 73.8 43.2 75 31 Z"
            fill="url(#cx-star-grad)"
          />
        </g>
      </svg>
    </div>
  );
}

function Empty({ state, store }) {
  const ready = store.ready();
  const lang = state.lang;
  const host = state.host || t(lang, 'empty.desc.fallbackHost');
  return (
    <div className="cx-empty">
      <CortexaLogoMark />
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
