(function () {
  'use strict';
  if (self.CORTEXA_COMMON) return;

  const LANG_KEY = 'cortexa_lang';
  let pref = 'auto';

  function normalizePref(value) {
    return value === 'zh' || value === 'en' ? value : 'auto';
  }

  function uiLanguage() {
    try {
      if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getUILanguage === 'function') {
        return String(chrome.i18n.getUILanguage() || '');
      }
    } catch (_) { }
    return '';
  }

  function isZh() {
    if (pref === 'zh') return true;
    if (pref === 'en') return false;
    return /^zh/i.test(uiLanguage());
  }

  function L(zh, en) {
    return isZh() ? zh : en;
  }

  function setLang(value) {
    pref = normalizePref(value);
    return pref;
  }

  let ready = Promise.resolve();
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const pending = chrome.storage.local.get(LANG_KEY);
      if (pending && typeof pending.then === 'function') {
        ready = pending.then(data => { setLang(data && data[LANG_KEY]); }).catch(() => { });
      }
    }
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged &&
      typeof chrome.storage.onChanged.addListener === 'function') {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area && area !== 'local') return;
        if (changes && changes[LANG_KEY]) setLang(changes[LANG_KEY].newValue);
      });
    }
  } catch (_) { }

  function abortError(message) {
    const error = new Error(message || L('已中止', 'Aborted'));
    error.name = 'AbortError';
    return error;
  }

  function raceAbort(promise, signal) {
    if (!signal) return Promise.resolve(promise);
    if (signal.aborted) return Promise.reject(abortError());
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(abortError());
      signal.addEventListener('abort', onAbort, { once: true });
      Promise.resolve(promise).then(
        value => {
          signal.removeEventListener('abort', onAbort);
          resolve(value);
        },
        error => {
          signal.removeEventListener('abort', onAbort);
          reject(error);
        }
      );
    });
  }

  function timeoutSignal(ms) {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
    return undefined;
  }

  function withTimeout(signal, ms) {
    const timeout = timeoutSignal(ms);
    if (!signal) return timeout;
    if (!timeout) return signal;
    if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);
    return signal;
  }

  self.CORTEXA_COMMON = {
    L,
    isZh,
    setLang,
    get lang() { return pref; },
    get ready() { return ready; },
    abortError,
    raceAbort,
    timeoutSignal,
    withTimeout
  };
})();
