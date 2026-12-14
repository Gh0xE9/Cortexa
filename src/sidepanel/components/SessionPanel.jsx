import { useEffect } from 'react';
import { timeAgo } from '../util.js';
import { t } from '../i18n.js';
import { IconClose, IconPlus, IconTrash } from './icons.jsx';

export default function SessionPanel({ state, store }) {
  const items = state.sessions || [];
  const lang = state.lang;

  useEffect(() => {
    if (!state.drawer) return undefined;
    const onKey = event => {
      if (event.key === 'Escape') store.toggleDrawer(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [state.drawer, store]);

  return (
    <div
      className="cx-drawer-wrap"
      data-open={state.drawer ? '1' : '0'}
      aria-hidden={!state.drawer}
      inert={state.drawer ? undefined : ''}
    >
      <div className="cx-drawer-mask" onClick={() => store.toggleDrawer(false)} />
      <aside className="cx-drawer" role="dialog" aria-modal="true" aria-label={t(lang, 'drawer.title')}>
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
