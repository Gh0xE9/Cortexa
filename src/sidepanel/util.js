import { resolveLocale, t } from './i18n.js';

export function send(message) {
  return new Promise(resolve => {
    try {
      chrome.runtime.sendMessage(message, response => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response || { ok: false, error: t('auto', 'err.noResponse') });
      });
    } catch (error) {
      resolve({ ok: false, error: (error && error.message) || String(error) });
    }
  });
}

export function hostOf(url) {
  try {
    return new URL(url).hostname || '';
  } catch (_) {
    return '';
  }
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(String(text || ''));
    return true;
  } catch (_) {
    try {
      const ta = document.createElement('textarea');
      ta.value = String(text || '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }
}

export function timeAgo(ts, lang = 'auto') {
  const value = Number(ts) || 0;
  if (!value) return '';
  const diff = Math.max(0, Date.now() - value);
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return t(lang, 'time.justNow');
  const min = Math.floor(sec / 60);
  if (min < 60) return t(lang, 'time.minAgo', { n: min });
  const hour = Math.floor(min / 60);
  if (hour < 24) return t(lang, 'time.hourAgo', { n: hour });
  const day = Math.floor(hour / 24);
  if (day < 30) return t(lang, 'time.dayAgo', { n: day });
  return new Date(value).toLocaleDateString(resolveLocale(lang) === 'zh' ? 'zh-CN' : 'en');
}

export function applyTheme(mode) {
  const root = typeof document !== 'undefined' ? document.documentElement : null;
  if (!root) return;
  if (mode === 'dark' || mode === 'light') root.dataset.theme = mode;
  else delete root.dataset.theme;
}

const NOT_DETECTED = /\s*\((?:not detected|未检测到)\)\s*$/i;

export function visibleBridgeProviders(list) {
  return (Array.isArray(list) ? list : [])
    .filter(p => p && p.id && p.available !== false && !NOT_DETECTED.test(String(p.name || '')))
    .map(p => ({
      ...p,
      name: String(p.name || p.id).replace(NOT_DETECTED, ''),
      models: Array.isArray(p.models) ? p.models.filter(m => m && m.id) : []
    }));
}

export function prefersReducedMotion() {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (_) {
    return false;
  }
}

export function isMac() {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (!nav) return false;
    const platform = (nav.userAgentData && nav.userAgentData.platform) || nav.platform || '';
    return /mac/i.test(platform);
  } catch (_) {
    return false;
  }
}
