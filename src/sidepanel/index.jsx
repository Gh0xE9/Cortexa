import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { AgentStore } from './store.js';

const rootEl = document.getElementById('app');
if (rootEl) {
  const settingsPage = new URLSearchParams(location.search).get('mode') === 'settings';
  const store = new AgentStore();
  store.init({ settingsPage });
  createRoot(rootEl).render(<App store={store} settingsPage={settingsPage} />);
}
