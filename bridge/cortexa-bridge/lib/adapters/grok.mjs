import { createOpenAiCompatAdapter } from './openai-compat.mjs';

export function createGrokAdapter(options = {}) {
  return createOpenAiCompatAdapter({
    id: 'grok',
    name: 'Grok (xAI)',
    label: 'Grok',
    defaultModel: 'grok-3',
    models: [
      { id: 'grok-4', name: 'Grok 4' },
      { id: 'grok-3', name: 'Grok 3' },
      { id: 'grok-3-mini', name: 'Grok 3 Mini (Reasoning)' },
      { id: 'grok-3-fast', name: 'Grok 3 Fast' }
    ],
    getKey: () => options.apiKey || process.env.XAI_API_KEY || process.env.GROK_API_KEY || '',
    getBase: () => (options.baseUrl || process.env.XAI_BASE_URL || 'https://api.x.ai/v1').replace(/\/+$/, ''),
    missingKeyMessage: 'XAI_API_KEY (or GROK_API_KEY) environment variable is not set'
  });
}

export const grokAdapter = createGrokAdapter();
