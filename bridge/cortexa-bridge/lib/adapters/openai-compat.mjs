import { openAiToolSchema } from '../tools.mjs';
import { BridgeError, abortError, isAbortError } from '../errors.mjs';

const MAX_STEPS = 30;

export function buildSystemPrompt(poweredBy) {
  return [
    `You are Cortexa (powered by ${poweredBy}), an AI browser agent running in the Chrome side panel.`,
    'You can call browser tools to inspect pages, take screenshots, click, type, switch tabs and inspect network traffic to help the user complete web tasks efficiently.',
    'Observe before acting. Keep answers concise and direct.',
    'Never use emoji.'
  ].join('\n');
}

/**
 * Generic OpenAI chat-completions adapter with function calling (used by Grok and DeepSeek).
 */
export function createOpenAiCompatAdapter(spec) {
  const { id, name, label, defaultModel, models, getKey, getBase, missingKeyMessage } = spec;
  const systemPrompt = buildSystemPrompt(label);

  return {
    id,
    name,

    async detect() {
      return Boolean(getKey());
    },

    models() {
      return models.map(m => ({ ...m }));
    },

    async run({ prompt, history, context, model, tools, emit, callBrowserTool, signal }) {
      const apiKey = getKey();
      if (!apiKey) throw new BridgeError(missingKeyMessage, 'missing_api_key');
      const throwIfAborted = () => {
        if (signal && signal.aborted) throw abortError();
      };

      const activeModel = model || defaultModel;
      const systemLines = [systemPrompt];
      if (context && context.url) {
        systemLines.push(`\n[Active Browser Tab]\nTitle: ${context.title || ''}\nURL: ${context.url}`);
      }

      const messages = [{ role: 'system', content: systemLines.join('\n') }];
      for (const item of history || []) {
        if (!item || !item.role || !item.content) continue;
        messages.push({ role: item.role === 'user' ? 'user' : 'assistant', content: String(item.content) });
      }
      messages.push({ role: 'user', content: String(prompt || '') });

      const toolSchemas = openAiToolSchema(tools);
      let answer = '';
      let usage = null;

      for (let step = 0; step < MAX_STEPS; step++) {
        throwIfAborted();
        const res = await fetch(`${getBase()}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: activeModel,
            messages,
            tools: toolSchemas,
            tool_choice: 'auto',
            stream: false
          }),
          signal
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new BridgeError(`${label} API returned ${res.status}: ${text.slice(0, 240)}`, 'upstream_error');
        }
        const data = await res.json();
        throwIfAborted();
        usage = data.usage || usage;
        const msg = (data.choices && data.choices[0] && data.choices[0].message) || {};
        if (msg.reasoning_content) emit({ type: 'reasoning', text: msg.reasoning_content });
        if (msg.content) {
          const text = (answer ? '\n\n' : '') + msg.content;
          answer += text;
          emit({ type: 'delta', text });
        }
        const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
        if (!calls.length) break;

        const assistantEntry = { role: 'assistant', content: msg.content || '', tool_calls: calls };
        if (msg.reasoning_content) assistantEntry.reasoning_content = msg.reasoning_content;
        messages.push(assistantEntry);

        for (const call of calls) {
          throwIfAborted();
          const toolName = call.function && call.function.name;
          let args = {};
          try { args = call.function && call.function.arguments ? JSON.parse(call.function.arguments) : {}; } catch (_) { }
          let result;
          try {
            result = await callBrowserTool(toolName, args);
          } catch (err) {
            if (isAbortError(err) || (signal && signal.aborted)) throw abortError();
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
