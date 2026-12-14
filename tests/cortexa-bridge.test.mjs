import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRegistry } from '../bridge/cortexa-bridge/lib/registry.mjs';
import { createBridgeServer } from '../bridge/cortexa-bridge/lib/server.mjs';
import { createGrokAdapter } from '../bridge/cortexa-bridge/lib/adapters/grok.mjs';

test('cortexa-bridge: /v1/health、/v1/models 与 Grok 适配器工具回调完整闭环', async () => {
  // 1. Mock xAI Grok API server
  let grokCalls = 0;
  const fakeGrok = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    grokCalls += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (grokCalls === 1) {
      res.end(JSON.stringify({
        choices: [{
          message: {
            role: 'assistant',
            content: '',
            reasoning_content: '先读取页面文本',
            tool_calls: [{ id: 'g_1', type: 'function', function: { name: 'page_text', arguments: '{"maxChars":500}' } }]
          }
        }]
      }));
      return;
    }
    res.end(JSON.stringify({
      choices: [{
        message: { role: 'assistant', content: 'Grok 已完成读取：页面正常。' }
      }]
    }));
  });
  await new Promise(resolve => fakeGrok.listen(0, '127.0.0.1', resolve));
  const grokPort = fakeGrok.address().port;

  const grok = createGrokAdapter({ apiKey: 'xai-test', baseUrl: `http://127.0.0.1:${grokPort}/v1` });
  const registry = createRegistry([grok]);
  const bridge = createBridgeServer({ registry, token: 'secret-token-123456' });
  await new Promise(resolve => bridge.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${bridge.address().port}`;

  try {
    const health = await fetch(`${base}/v1/health`).then(r => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.name, 'cortexa-bridge');

    const models = await fetch(`${base}/v1/models`, {
      headers: { 'X-MAPUS-TOKEN': 'secret-token-123456' }
    }).then(r => r.json());
    assert.equal(models.ok, true);
    assert.equal(models.providers[0].id, 'grok');
    assert.equal(models.providers[0].available, true);

    const turnRes = await fetch(`${base}/v1/turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-MAPUS-TOKEN': 'secret-token-123456' },
      body: JSON.stringify({ provider: 'grok', model: 'grok-3', prompt: '读一下页面', sessionId: 's1' })
    });

    const events = [];
    const reader = turnRes.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const ev = JSON.parse(line);
        events.push(ev);
        if (ev.type === 'tool_request') {
          await fetch(`${base}/v1/rpc`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-MAPUS-TOKEN': 'secret-token-123456' },
            body: JSON.stringify({ id: ev.id, ok: true, result: { title: 'Demo', text: 'Hello Cortexa' } })
          });
        }
      }
    }

    assert.ok(events.some(e => e.type === 'tool_request' && e.tool === 'page_text'));
    assert.ok(events.some(e => e.type === 'reasoning'));
    const doneEv = events.find(e => e.type === 'done');
    assert.ok(doneEv && /Grok 已完成读取/.test(doneEv.answer));
  } finally {
    await new Promise(resolve => bridge.close(resolve));
    await new Promise(resolve => fakeGrok.close(resolve));
  }
});
