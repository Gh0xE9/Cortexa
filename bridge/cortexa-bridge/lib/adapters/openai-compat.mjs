import { openAiToolSchema } from '../tools.mjs';
import { trimToolResult } from '../format.mjs';
import { BridgeError, abortError, isAbortError } from '../errors.mjs';

const DEFAULT_MAX_STEPS = 30;
const MODELS_TIMEOUT_MS = 8000;

export function buildSystemPrompt(poweredBy) {
  return [
    `You are Cortexa (powered by ${poweredBy}), an AI browser agent running in the Chrome side panel.`,
    'You can call browser tools to inspect pages, take screenshots, click, type, switch tabs and inspect network traffic to help the user complete web tasks efficiently.',
    'Observe before acting. Keep answers concise and direct.',
    'Never use emoji.'
  ].join('\n');
}

/**
 * 解析 SSE 流：逐行读 data: {...}，遇到 [DONE] 结束。
 * content 增量推给侧边栏，reasoning_content 增量单独推，
 * tool_calls 按 index 累积（参数是分片到达的）。
 */
async function readSse(res, { onDelta, onReasoning }) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const toolCalls = new Map();
  let buffer = '';
  let content = '';
  let reasoning = '';
  let usage = null;
  let finished = false;

  const handle = payload => {
    if (!payload || typeof payload !== 'object') return;
    if (payload.usage) usage = payload.usage;
    const choice = Array.isArray(payload.choices) ? payload.choices[0] : null;
    if (!choice) return;
    const delta = choice.delta || choice.message || {};
    if (typeof delta.content === 'string' && delta.content) {
      content += delta.content;
      if (onDelta) onDelta(delta.content);
    }
    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
      reasoning += delta.reasoning_content;
      if (onReasoning) onReasoning(delta.reasoning_content);
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const call of delta.tool_calls) {
        const index = Number.isInteger(call.index) ? call.index : 0;
        const entry = toolCalls.get(index) || { id: '', type: 'function', function: { name: '', arguments: '' } };
        if (call.id) entry.id = call.id;
        if (call.type) entry.type = call.type;
        const fn = call.function || {};
        if (fn.name) entry.function.name = fn.name;
        if (typeof fn.arguments === 'string') entry.function.arguments += fn.arguments;
        toolCalls.set(index, entry);
      }
    }
  };

  while (!finished) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index = buffer.indexOf('\n');
    while (index !== -1) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      index = buffer.indexOf('\n');
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      if (data === '[DONE]') {
        finished = true;
        break;
      }
      try { handle(JSON.parse(data)); } catch (_) { }
    }
  }

  const message = { role: 'assistant', content };
  if (reasoning) message.reasoning_content = reasoning;
  const calls = Array.from(toolCalls.values()).filter(call => call.function && call.function.name);
  if (calls.length) message.tool_calls = calls;
  return { message, usage };
}

/**
 * Generic OpenAI chat-completions adapter with function calling (used by Grok and DeepSeek).
 */
export function createOpenAiCompatAdapter(spec) {
  const { id, name, label, defaultModel, models, getKey, getBase, missingKeyMessage } = spec;
  const defaultSystemPrompt = buildSystemPrompt(label);

  async function chatCompletion({ apiKey, payload, stream, signal, emit }) {
    const res = await fetch(`${getBase()}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({ ...payload, stream }),
      signal
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new BridgeError(`${label} API returned ${res.status}: ${text.slice(0, 240)}`, 'upstream_error');
    }
    const contentType = String((res.headers && res.headers.get && res.headers.get('content-type')) || '');
    if (contentType.includes('text/event-stream')) {
      const parsed = await readSse(res, {
        onDelta: text => emit({ type: 'delta', text }),
        onReasoning: text => emit({ type: 'reasoning', text })
      });
      return { message: parsed.message, usage: parsed.usage, sse: true };
    }
    // 服务端没有返回 SSE：按普通响应体解析，调用方会把本轮切到非流式
    const data = await res.json().catch(() => null);
    if (!data || !Array.isArray(data.choices)) {
      throw new BridgeError(`${label} API returned a non-SSE response that is not a chat completion`, 'upstream_not_sse');
    }
    const message = (data.choices[0] && data.choices[0].message) || {};
    return { message, usage: data.usage || null, sse: false };
  }

  return {
    id,
    name,

    async detect() {
      return Boolean(getKey());
    },

    models() {
      return models.map(m => ({ ...m }));
    },

    /** 远端模型表：OpenAI 兼容接口都提供 /models，失败时静默退回静态表。 */
    async fetchModels() {
      const apiKey = getKey();
      if (!apiKey) return [];
      try {
        const res = await fetch(`${getBase()}/models`, {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(MODELS_TIMEOUT_MS)
        });
        if (!res.ok) return [];
        const data = await res.json().catch(() => null);
        const list = data && Array.isArray(data.data) ? data.data : [];
        return list
          .map(m => ({ id: String((m && m.id) || ''), name: String((m && m.name) || (m && m.id) || '') }))
          .filter(m => m.id);
      } catch (_) {
        return [];
      }
    },

    async run({ prompt, history, context, model, tools, systemPrompt, maxSteps, emit, callBrowserTool, signal }) {
      const apiKey = getKey();
      if (!apiKey) throw new BridgeError(missingKeyMessage, 'missing_api_key');
      const throwIfAborted = () => {
        if (signal && signal.aborted) throw abortError();
      };

      const activeModel = model || defaultModel;
      const systemLines = [
        typeof systemPrompt === 'string' && systemPrompt.trim() ? systemPrompt.trim() : defaultSystemPrompt
      ];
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
      const stepBudget = Math.max(1, Math.min(200, Math.floor(
        Number(maxSteps) > 0 ? Number(maxSteps) : (Number(spec.maxSteps) > 0 ? Number(spec.maxSteps) : DEFAULT_MAX_STEPS)
      )));
      let answer = '';
      let usage = null;
      let useStream = true;
      let finished = false;

      for (let step = 0; step < stepBudget; step++) {
        throwIfAborted();
        const payload = { model: activeModel, messages, tools: toolSchemas, tool_choice: 'auto' };
        let message = null;
        let stepUsage = null;
        let sse = false;
        try {
          const res = await chatCompletion({ apiKey, payload, stream: useStream, signal, emit });
          message = res.message;
          stepUsage = res.usage;
          sse = res.sse;
          // 服务端不支持 SSE：本轮后续都改用非流式，别再撞同一堵墙
          if (!sse) useStream = false;
        } catch (err) {
          if (isAbortError(err) || (signal && signal.aborted)) throw abortError();
          if (!useStream) throw err;
          // 流式请求失败：回退一次非流式请求，不要整轮失败
          useStream = false;
          const res = await chatCompletion({ apiKey, payload, stream: false, signal, emit });
          message = res.message;
          stepUsage = res.usage;
          sse = res.sse;
        }
        throwIfAborted();

        if (stepUsage) usage = stepUsage;
        if (message.reasoning_content && !sse) emit({ type: 'reasoning', text: message.reasoning_content });
        if (message.content) {
          if (sse) {
            // SSE 已经逐块推过了，这里只累加最终文本
            answer += message.content;
          } else {
            const text = (answer ? '\n\n' : '') + message.content;
            answer += text;
            emit({ type: 'delta', text });
          }
        }

        const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
        if (!calls.length) {
          finished = true;
          break;
        }

        const assistantEntry = { role: 'assistant', content: message.content || '', tool_calls: calls };
        if (message.reasoning_content) assistantEntry.reasoning_content = message.reasoning_content;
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
            content: trimToolResult(result ?? { ok: true })
          });
        }
      }

      // 步数用完还需要工具调用：告诉侧边栏这一轮没跑完
      return { answer, usage, exhausted: !finished };
    }
  };
}
