importScripts(
  '/background/common.js',
  '/background/page-helpers.js',
  '/background/browser.js',
  '/background/agent.js',
  '/background/dsh-bridge.js'
);

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(error => console.warn('[Cortexa] 侧边栏行为设置失败:', error.message));

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== 'CORTEXA_ACTIVE_TAB') return false;
  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    if (chrome.runtime.lastError) {
      sendResponse({ ok: false });
      return;
    }
    const tab = tabs && tabs[0];
    if (!tab) {
      sendResponse({ ok: false });
      return;
    }
    sendResponse({
      ok: true,
      tab: { id: tab.id, url: tab.url, title: tab.title, favIconUrl: tab.favIconUrl }
    });
  });
  return true;
});
