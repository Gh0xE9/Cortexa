import { openAiToolSchema } from '../tools.mjs';

const SYSTEM_PROMPT = [
  '你是 Cortexa（由 DeepSeek 驱动），运行在 Chrome 侧边栏里的 AI 浏览器智能体。',
  '你可以调用浏览器工具查看页面、截图、点击、输入、切换标签页与抓包，帮助用户高效完成网页任务。',
  '先观察再行动，回答简洁直接，不使用 Emoji 表情符号。'
].join('\n');

export function createDeepSeekAdapter(options = {}) {
  const getKey = () => options.apiKey || process.env.DEEPSEEK_API_KEY || '';
  const getBase = () => (options.baseUrl || process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/+$/, '');

  return {
    id: 'deepseek',
    name: 'DeepSeek',

    async detect() {
      return Boolean(getKey());
    },

    models() {
      return [
        { id: 'deepseek-chat', name: 'DeepSeek Chat' },
        { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' }
      ];
    },

    async run({ prompt, history, context, model, emit, callBrowserTool, signal }) {
      const apiKey = getKey();
      if (!apiKey) throw new Error('未设置 DEEPSEEK_API_KEY 环境变量');

      const activeModel = model || 'deepseek-chat';
      const systemLines = [SYSTEM_PROMPT];
      if (context && context.url) {
        systemLines.push(`\n[Active Browser Tab]\nTitle: ${context.title || ''}\nURL: ${context.url}`);
      }

      const messages = [{ role: 'system', content: systemLines.join('\n') }];
      for (const item of history || []) {
        if (!item || !item.role || !item.content) continue;
        messages.push({ role: item.role === 'user' ? 'user' : 'assistant', content: String(item.content) });
      }
      messages.push({ role: 'user', content: prompt });

      const tools = openAiToolSchema();
      let answer = '';
      let usage = null;

      for (let step = 0; step < 30; step++) {
        if (signal && signal.aborted) throw new DOMException('已中止', 'AbortError');
        const res = await fetch(`${getBase()}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: activeModel,
            messages,
            tools,
            tool_choice: 'auto',
            stream: false
          }),
          signal
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new Error(`DeepSeek API returned ${res.status}: ${text.slice(0, 240)}`);
        }
        const data = await res.json();
        usage = data.usage || usage;
        const msg = (data.choices && data.choices[0] && data.choices[0].message) || {};
        if (msg.reasoning_content) emit({ type: 'reasoning', text: msg.reasoning_content });
        if (msg.content) {
          answer += (answer ? '\n' : '') + msg.content;
          emit({ type: 'delta', text: msg.content });
        }
        const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
        if (!calls.length) break;

        const assistantEntry = { role: 'assistant', content: msg.content || '', tool_calls: calls };
        if (msg.reasoning_content) assistantEntry.reasoning_content = msg.reasoning_content;
        messages.push(assistantEntry);

        for (const call of calls) {
          const name = call.function && call.function.name;
          let args = {};
          try { args = call.function && call.function.arguments ? JSON.parse(call.function.arguments) : {}; } catch (_) { }
          let result;
          try {
            result = await callBrowserTool(name, args);
          } catch (err) {
            result = { error: err.message };
          }
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify(result ?? { ok: true }).slice(0, 24000)
          });
        }
      }

      return { answer, usage };
    }
  };
}

export const deepseekAdapter = createDeepSeekAdapter();
