import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { AgentStore } from './store.js';

const rootEl = document.getElementById('app');
if (rootEl) {
  const settingsPage = new URLSearchParams(location.search).get('mode') === 'settings';
  const store = new AgentStore();
  store.init({ settingsPage });
  const flush = () => {
    if (store.saveTimer) store.flush();
    if (store.state && store.state.picking) store.stopPicker();
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  createRoot(rootEl).render(<App store={store} settingsPage={settingsPage} />);
}
