import { useEffect, useRef } from 'react';
import { timeAgo } from '../util.js';
import { t } from '../i18n.js';
import { IconClose, IconPlus, IconTrash } from './icons.jsx';

export default function SessionPanel({ state, store }) {
  const items = state.sessions || [];
  const lang = state.lang;
  const panelRef = useRef(null);
  const restoreRef = useRef(null);

  useEffect(() => {
    if (!state.drawer) return undefined;
    const onKey = event => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        store.toggleDrawer(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const root = panelRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
      ).filter(el => !el.disabled && el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !root.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    restoreRef.current = document.activeElement;
    const root = panelRef.current;
    if (root) {
      const target = root.querySelector('.cx-drawer-head .cx-icon-btn') || root;
      if (target && typeof target.focus === 'function') target.focus();
    }
    return () => {
      document.removeEventListener('keydown', onKey, true);
      const restore = restoreRef.current;
      if (restore && typeof restore.focus === 'function' && document.contains(restore)) restore.focus();
    };
  }, [state.drawer, store]);

  return (
    <div
      className="cx-drawer-wrap"
      data-open={state.drawer ? '1' : '0'}
      aria-hidden={!state.drawer}
      inert={state.drawer ? undefined : ''}
    >
      <div className="cx-drawer-mask" onClick={() => store.toggleDrawer(false)} />
      <aside
        className="cx-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'drawer.title')}
        ref={panelRef}
        tabIndex={-1}
      >
        <div className="cx-drawer-head">
          <div className="cx-drawer-title">{t(lang, 'drawer.title')}</div>
          <button type="button" className="cx-icon-btn" onClick={() => store.newSession()} title={t(lang, 'header.newChat')}>
            <IconPlus />
          </button>
          <button type="button" className="cx-icon-btn" onClick={() => store.toggleDrawer(false)} title={t(lang, 'drawer.close')}>
            <IconClose />
          </button>
        </div>

        <div className="cx-drawer-scope">
          <div className="cx-seg">
            <button
              type="button"
              className={state.scope === 'all' ? 'on' : ''}
              onClick={() => store.setScope('all')}
            >
              {t(lang, 'drawer.all')}
            </button>
            <button
              type="button"
              className={state.scope === 'site' ? 'on' : ''}
              onClick={() => store.setScope('site')}
            >
              {t(lang, 'drawer.site')}
            </button>
          </div>
        </div>

        <div className="cx-drawer-list">
          {items.map(item => (
            <div
              key={item.id}
              className={`cx-sess-row${state.session && state.session.id === item.id ? ' active' : ''}`}
            >
              <div
                className="cx-sess-main"
                role="button"
                tabIndex={0}
                onClick={() => store.openSession(item.id)}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    store.openSession(item.id);
                  }
                }}
              >
                <div className="cx-sess-title">{item.preview || t(lang, 'empty.emptySession')}</div>
                <div className="cx-sess-meta">
                  {state.scope === 'all' && item.site ? <span>{item.site}</span> : null}
                  <span>{t(lang, 'drawer.msgCount', { count: item.count })}</span>
                  <span>· {timeAgo(item.updatedAt, lang)}</span>
                </div>
              </div>
              <button
                type="button"
                className="cx-sess-del"
                onClick={() => store.removeSession(item.id)}
                title={t(lang, 'drawer.deleteTip')}
                aria-label={t(lang, 'drawer.deleteTip')}
              >
                <IconTrash />
              </button>
            </div>
          ))}
          {!items.length ? (
            <div className="cx-drawer-empty">
              {t(lang, state.scope === 'site' ? 'drawer.emptySite' : 'drawer.emptyAll')}
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
