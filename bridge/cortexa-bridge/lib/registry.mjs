import { claudeAdapter } from './adapters/claude.mjs';
import { codexAdapter } from './adapters/codex.mjs';
import { grokAdapter } from './adapters/grok.mjs';
import { deepseekAdapter } from './adapters/deepseek.mjs';

const DEFAULT_DETECT_CACHE_MS = 30000;

function cleanName(name, fallback) {
  return String(name || fallback || '').replace(/\s*\(\s*not detected\s*\)/gi, '').trim() || String(fallback || '');
}

/** 远端模型表优先，本地静态表里没出现过的模型补在后面。 */
function mergeModels(remote, local) {
  const out = [];
  const seen = new Set();
  for (const list of [remote, local]) {
    for (const m of list || []) {
      if (!m || !m.id) continue;
      const id = String(m.id);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, name: cleanName(m.name, id) });
    }
  }
  return out;
}

/** 拉取远端模型表时的超时保护：宁可少几个模型，也不能把 /v1/models 拖死。 */
function withTimeout(promise, ms) {
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(new Error('fetchModels timeout')), ms);
      if (typeof timer.unref === 'function') timer.unref();
    })
  ]);
}

export function createRegistry(customAdapters = null, options = {}) {
  const cacheMs = Number.isFinite(options.detectCacheMs) ? options.detectCacheMs : DEFAULT_DETECT_CACHE_MS;
  const adapters = new Map();
  const detectCache = new Map(); // adapterId -> { at, promise }
  const list = customAdapters || [claudeAdapter, codexAdapter, grokAdapter, deepseekAdapter];
  for (const adapter of list) {
    if (adapter && adapter.id) adapters.set(adapter.id, adapter);
  }

  function detect(adapter) {
    const now = Date.now();
    const cached = detectCache.get(adapter.id);
    if (cached && now - cached.at < cacheMs) return cached.promise;
    const promise = Promise.resolve()
      .then(() => adapter.detect())
      .then(Boolean, () => false);
    detectCache.set(adapter.id, { at: now, promise });
    return promise;
  }

  return {
    register(adapter) {
      if (adapter && adapter.id) {
        adapters.set(adapter.id, adapter);
        detectCache.delete(adapter.id);
      }
    },

    invalidate() {
      detectCache.clear();
    },

    has(id) {
      return adapters.has(id);
    },

    async listProviders() {
      const items = Array.from(adapters.values());
      return await Promise.all(items.map(async adapter => {
        const available = await detect(adapter);
        let models = [];
        try { models = adapter.models() || []; } catch (_) { models = []; }
        // 远端模型表：拉取失败时静默退回静态表，不影响整体可用性
        if (typeof adapter.fetchModels === 'function') {
          try {
            const remote = await withTimeout(adapter.fetchModels(), 6000);
            if (Array.isArray(remote) && remote.length) models = mergeModels(remote, models);
          } catch (_) { }
        }
        return {
          id: adapter.id,
          name: cleanName(adapter.name, adapter.id),
          available,
          models: models
            .filter(m => m && m.id)
            .map(m => ({ id: String(m.id), name: cleanName(m.name, m.id) }))
        };
      }));
    },

    /**
     * Explicit id: the adapter must exist and be available, otherwise null.
     * No id: the first available adapter, or null when none is available.
     */
    async resolveAdapter(id) {
      if (id) {
        const adapter = adapters.get(id);
        if (!adapter) return null;
        return (await detect(adapter)) ? adapter : null;
      }
      const items = Array.from(adapters.values());
      const flags = await Promise.all(items.map(a => detect(a)));
      return items.find((_, idx) => flags[idx]) || null;
    }
  };
}
