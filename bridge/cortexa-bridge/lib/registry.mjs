import { claudeAdapter } from './adapters/claude.mjs';
import { codexAdapter } from './adapters/codex.mjs';
import { grokAdapter } from './adapters/grok.mjs';
import { deepseekAdapter } from './adapters/deepseek.mjs';

const DEFAULT_DETECT_CACHE_MS = 30000;

function cleanName(name, fallback) {
  return String(name || fallback || '').replace(/\s*\(\s*not detected\s*\)/gi, '').trim() || String(fallback || '');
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
