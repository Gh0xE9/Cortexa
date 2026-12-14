import { createOpenAiCompatAdapter } from './openai-compat.mjs';

export function createDeepSeekAdapter(options = {}) {
  return createOpenAiCompatAdapter({
    id: 'deepseek',
    name: 'DeepSeek',
    label: 'DeepSeek',
    defaultModel: 'deepseek-chat',
    models: [
      { id: 'deepseek-chat', name: 'DeepSeek Chat' },
      { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' }
    ],
    getKey: () => options.apiKey || process.env.DEEPSEEK_API_KEY || '',
    getBase: () => (options.baseUrl || process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/+$/, ''),
    missingKeyMessage: 'DEEPSEEK_API_KEY environment variable is not set'
  });
}

export const deepseekAdapter = createDeepSeekAdapter();
