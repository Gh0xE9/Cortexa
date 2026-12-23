import { t } from '../i18n.js';
import {
  IconPlus,
  IconSettings,
  IconSidebar,
  IconThemeAuto,
  IconThemeDark,
  IconThemeLight
} from './icons.jsx';

const LOGO_URL = chrome.runtime.getURL('icons/icon48.png');

export default function Header({ state, store }) {
  const ready = store.ready();
  const lang = state.lang;
  const dot = !state.configLoaded ? 'idle' : !ready ? 'off' : state.streaming ? 'busy' : 'ok';
  const ThemeIcon = state.theme === 'dark' ? IconThemeDark : state.theme === 'light' ? IconThemeLight : IconThemeAuto;
  const themeKey = state.theme === 'dark' ? 'header.theme.dark' : state.theme === 'light' ? 'header.theme.light' : 'header.theme.auto';

  return (
    <header className="cx-header">
      <div className="cx-header-left">
        <div className="cx-brand">
          <img src={LOGO_URL} alt="Cortexa" className="cx-brand-logo" draggable={false} />
          <span>Cortexa</span>
        </div>
        {state.host ? (
          <span className="cx-site-pill" title={state.tabUrl || state.host}>
            <span className="cx-dot" data-state={dot} aria-hidden="true" />
            <span className="cx-site-label">{state.host}</span>
          </span>
        ) : (
          <span className="cx-dot" data-state={dot} aria-hidden="true" />
        )}
      </div>
      <div className="cx-header-actions">
        <button
          type="button"
          className="cx-icon-btn"
          onClick={() => store.newSession()}
          title={t(lang, 'header.newChat')}
        >
          <IconPlus />
        </button>
        <button
          type="button"
          className={`cx-icon-btn${state.drawer ? ' active' : ''}`}
          onClick={() => store.toggleDrawer()}
          title={t(lang, 'header.history')}
        >
          <IconSidebar />
          {state.sessions.length ? <i className="cx-icon-dot" /> : null}
        </button>
        <button
          type="button"
          className="cx-icon-btn"
          onClick={() => store.cycleTheme()}
          title={t(lang, themeKey)}
        >
          <ThemeIcon />
        </button>
        <button
          type="button"
          className="cx-icon-btn"
          onClick={() => store.openSettingsTab()}
          title={t(lang, 'header.settings')}
        >
          <IconSettings />
        </button>
      </div>
    </header>
  );
}
