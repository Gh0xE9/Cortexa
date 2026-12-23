import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function loadAgent(baseUrl) {
  delete globalThis.CORTEXA_AGENT;
  const store = {
    cortexa_agent: {
      enabled: true,
      backend: 'builtin',
      provider: 'deepseek',
      baseUrl,
      apiKey: 'sk-test',
      model: 'deepseek-reasoner',
      streaming: false,
      autoContext: false,
      toolRounds: 5
    }
  };
  globalThis.self = globalThis;
  globalThis.chrome = {
    storage: {
      local: {
        get: async keys => {
          const list = Array.isArray(keys) ? keys : [keys];
          const out = {};
          for (const k of list) if (k in store) out[k] = store[k];
          return out;
        },
        set: async patch => { Object.assign(store, patch); },
        remove: async () => {}
      }
    },
    tabs: {
      get: async id => ({ id, url: 'https://example.com/', title: 'Example' }),
      query: async () => [{ id: 1, url: 'https://example.com/', title: 'Example' }]
    },
    runtime: {
      onConnect: { addListener() {} },
      onMessage: { addListener() {} }
    }
  };
  delete require.cache[require.resolve('../extension/background/agent.js')];
  require('../extension/background/common.js');
  require('../extension/background/agent.js');
  return globalThis.CORTEXA_AGENT;
}

test('思考模式下调用工具时必须把 reasoning_content 回传给模型接口', async () => {
  const receivedBodies = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    receivedBodies.push(body);

    if (receivedBodies.length === 1) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{
          message: {
            role: 'assistant',
            content: '我先看一下页面上下文。',
            reasoning_content: '需要先调用 page_context 确认当前页面。',
            tool_calls: [{
              id: 'call_1',
              type: 'function',
              function: { name: 'page_context', arguments: '{}' }
            }]
          }
        }]
      }));
      return;
    }

    const assistantToolMsg = body.messages.find(m => m.role === 'assistant' && Array.isArray(m.tool_calls));
    if (!assistantToolMsg || !assistantToolMsg.reasoning_content) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        error: { message: 'The `reasoning_content` in the thinking mode must be passed back to the API.' }
      }));
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      choices: [{
        message: {
          role: 'assistant',
          content: '页面是 Example。',
          reasoning_content: '已经拿到结果，直接回复用户。'
        }
      }]
    }));
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const agent = loadAgent(`http://127.0.0.1:${port}/v1`);
    const result = await agent.converse({
      tabId: 1,
      messages: [{ role: 'user', content: '看看当前页面' }],
      emit: () => {}
    });
    assert.equal(receivedBodies.length, 2);
    assert.match(result.answer, /页面是 Example/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
