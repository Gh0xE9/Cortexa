import { claudeAdapter } from './adapters/claude.mjs';
import { codexAdapter } from './adapters/codex.mjs';
import { grokAdapter } from './adapters/grok.mjs';
import { deepseekAdapter } from './adapters/deepseek.mjs';

export function createRegistry(customAdapters = null) {
  const adapters = new Map();
  const list = customAdapters || [claudeAdapter, codexAdapter, grokAdapter, deepseekAdapter];
  for (const adapter of list) {
    if (adapter && adapter.id) adapters.set(adapter.id, adapter);
  }

  return {
    register(adapter) {
      if (adapter && adapter.id) adapters.set(adapter.id, adapter);
    },

    async listProviders() {
      const items = Array.from(adapters.values());
      return await Promise.all(items.map(async adapter => {
        let available = false;
        try { available = await adapter.detect(); } catch (_) { available = false; }
        return {
          id: adapter.id,
          name: adapter.name,
          available,
          models: adapter.models()
        };
      }));
    },

    async resolveAdapter(id) {
      if (id && adapters.has(id)) return adapters.get(id);
      const items = Array.from(adapters.values());
      const flags = await Promise.all(items.map(async a => {
        try { return await a.detect(); } catch (_) { return false; }
      }));
      const found = items.find((_, idx) => flags[idx]);
      return found || items[0] || null;
    }
  };
}
