import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRegistry } from '../bridge/cortexa-bridge/lib/registry.mjs';
import { createBridgeServer } from '../bridge/cortexa-bridge/lib/server.mjs';
import { createGrokAdapter } from '../bridge/cortexa-bridge/lib/adapters/grok.mjs';
import { buildCodexArgs } from '../bridge/cortexa-bridge/lib/adapters/codex.mjs';
import { quoteWindowsArg, isValidModelId, validateModelId } from '../bridge/cortexa-bridge/lib/spawn.mjs';

const BRIDGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bridge/cortexa-bridge');
const PKG = JSON.parse(fs.readFileSync(path.join(BRIDGE_DIR, 'package.json'), 'utf8'));
const TOKEN = 'secret-token-123456';
const AUTH = { 'X-Cortexa-Token': TOKEN };

function fakeAdapter(id, run, { available = true, name = `Fake ${id}` } = {}) {
  return {
    id,
    name,
    detect: async () => available,
    models: () => [{ id: `${id}-m1`, name: `${id} model 1` }],
    run: run || (async () => ({ answer: 'ok' }))
  };
}

async function startBridge(adapters, { token = TOKEN } = {}) {
  const registry = createRegistry(adapters);
  const server = createBridgeServer({ registry, token });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  return {
    server,
    port,
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise(resolve => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    })
  };
}

function rawRequest(port, { method = 'GET', path: p = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (_) { }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

async function readNdjson(res, onEvent) {
  const events = [];
  const reader = res.body.getReader();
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
      if (onEvent) await onEvent(ev);
    }
  }
  return events;
}

function postTurn(base, body, extra = {}) {
  return fetch(`${base}/v1/turn`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...AUTH },
    body: JSON.stringify(body),
    ...extra
  });
}

function postJson(base, p, body, headers = AUTH) {
  return fetch(`${base}${p}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
}

test('health reports protocol v2 and package version without auth', async () => {
  const bridge = await startBridge([fakeAdapter('fake')]);
  try {
    const health = await fetch(`${bridge.base}/v1/health`).then(r => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.name, 'cortexa-bridge');
    assert.equal(health.protocol, 2);
    assert.equal(health.version, PKG.version);
    assert.equal(health.version, '0.0.4');
    assert.equal(health.authRequired, true);
    assert.equal(typeof health.uptimeMs, 'number');
  } finally {
    await bridge.close();
  }
});

test('auth: wrong or missing token is 401, primary and legacy headers accepted', async () => {
  const bridge = await startBridge([fakeAdapter('fake')]);
  try {
    const wrong = await fetch(`${bridge.base}/v1/tools`, { headers: { 'X-Cortexa-Token': 'secret-token-12345X' } });
    assert.equal(wrong.status, 401);
    const wrongBody = await wrong.json();
    assert.equal(wrongBody.ok, false);
    assert.equal(wrongBody.code, 'unauthorized');
    assert.doesNotMatch(wrongBody.error, /[\u4e00-\u9fff]/);

    const shorter = await fetch(`${bridge.base}/v1/tools`, { headers: { 'X-Cortexa-Token': 'x' } });
    assert.equal(shorter.status, 401);

    const missing = await fetch(`${bridge.base}/v1/tools`);
    assert.equal(missing.status, 401);

    const primary = await fetch(`${bridge.base}/v1/tools`, { headers: { 'X-Cortexa-Token': TOKEN } });
    assert.equal(primary.status, 200);
    const legacy = await fetch(`${bridge.base}/v1/tools`, { headers: { 'X-Mapus-Token': TOKEN } });
    assert.equal(legacy.status, 200);
  } finally {
    await bridge.close();
  }
});

test('/v1/catalog is an alias of /v1/tools', async () => {
  const bridge = await startBridge([fakeAdapter('fake')]);
  try {
    const tools = await fetch(`${bridge.base}/v1/tools`, { headers: AUTH }).then(r => r.json());
    const catalog = await fetch(`${bridge.base}/v1/catalog`, { headers: AUTH }).then(r => r.json());
    assert.equal(tools.ok, true);
    assert.ok(tools.tools.length > 0);
    assert.deepEqual(catalog, tools);
    for (const t of tools.tools) {
      assert.equal(typeof t.name, 'string');
      assert.equal(typeof t.description, 'string');
      assert.doesNotMatch(t.description, /[\u4e00-\u9fff]/);
    }
  } finally {
    await bridge.close();
  }
});

test('/v1/models lists providers with availability and never "(Not detected)"', async () => {
  const bridge = await startBridge([
    fakeAdapter('missing', null, { available: false, name: 'Missing CLI (Not detected)' }),
    fakeAdapter('ready')
  ]);
  try {
    const models = await fetch(`${bridge.base}/v1/models`, { headers: AUTH }).then(r => r.json());
    assert.equal(models.ok, true);
    assert.deepEqual(models.current, { provider: 'ready', model: 'ready-m1' });
    assert.equal(models.providers.length, 2);
    const missing = models.providers.find(p => p.id === 'missing');
    assert.equal(missing.available, false);
    assert.equal(models.providers.find(p => p.id === 'ready').available, true);
    assert.doesNotMatch(JSON.stringify(models), /Not detected/i);
    for (const p of models.providers) {
      assert.equal(typeof p.available, 'boolean');
      for (const m of p.models) assert.deepEqual(Object.keys(m).sort(), ['id', 'name']);
    }
  } finally {
    await bridge.close();
  }

  const none = await startBridge([fakeAdapter('missing', null, { available: false })]);
  try {
    const models = await fetch(`${none.base}/v1/models`, { headers: AUTH }).then(r => r.json());
    assert.equal(models.current, null);
  } finally {
    await none.close();
  }
});

test('turn: conversation maps to sessionId, tool_request -> /v1/rpc roundtrip, client tools reach adapter', async () => {
  let seen = null;
  const adapter = fakeAdapter('fake', async ctx => {
    seen = ctx;
    ctx.emit({ type: 'reasoning', text: 'reading the page' });
    const result = await ctx.callBrowserTool('page_text', { maxChars: 100 });
    ctx.emit({ type: 'delta', text: 'Page says: ' });
    ctx.emit({ type: 'delta', text: result.text });
    return { answer: `Page says: ${result.text}`, usage: { tokens: 3 } };
  });
  const bridge = await startBridge([adapter]);
  try {
    const clientTools = [
      { name: 'page_text', description: 'Read page text', parameters: { type: 'object', properties: { maxChars: { type: 'number' } } } },
      { name: 'bad name!', description: 'dropped' }
    ];
    const res = await postTurn(bridge.base, { conversation: 'conv-42', prompt: 'read', tools: clientTools, model: 'fake-m1' });
    assert.equal(res.status, 200);
    const events = await readNdjson(res, async ev => {
      if (ev.type === 'tool_request') {
        const rpc = await postJson(bridge.base, '/v1/rpc', { id: ev.id, ok: true, result: { text: 'Hello Cortexa' } });
        assert.equal(rpc.status, 200);
      }
    });
    const hello = events[0];
    assert.equal(hello.type, 'hello');
    assert.equal(hello.protocol, 2);
    assert.equal(hello.sessionId, 'conv-42');
    assert.match(hello.turnId, /^turn_/);
    assert.equal(hello.provider, 'fake');

    const req = events.find(e => e.type === 'tool_request');
    assert.equal(req.tool, 'page_text');
    assert.deepEqual(req.args, { maxChars: 100 });
    const done = events.find(e => e.type === 'done');
    assert.equal(done.answer, 'Page says: Hello Cortexa');
    assert.deepEqual(done.usage, { tokens: 3 });

    assert.equal(seen.sessionId, 'conv-42');
    assert.equal(seen.turnId, hello.turnId);
    assert.equal(seen.model, 'fake-m1');
    assert.deepEqual(seen.tools.map(t => t.name), ['page_text']);
    assert.equal(typeof seen.turnSecret, 'string');
    assert.ok(seen.turnSecret.length >= 32);
    assert.notEqual(seen.turnSecret, TOKEN);
    assert.equal(seen.bridgeToken, undefined);

    // Unknown rpc ids are rejected.
    const stale = await postJson(bridge.base, '/v1/rpc', { id: req.id, ok: true, result: {} });
    assert.equal(stale.status, 404);
  } finally {
    await bridge.close();
  }
});

test('turn: tool errors from /v1/rpc reject the adapter call; sessionId wins over conversation', async () => {
  const adapter = fakeAdapter('fake', async ctx => {
    try {
      await ctx.callBrowserTool('browser_click', { ref: 'e1' });
      return { answer: 'unexpected' };
    } catch (err) {
      return { answer: `failed: ${err.message}` };
    }
  });
  const bridge = await startBridge([adapter]);
  try {
    const res = await postTurn(bridge.base, { sessionId: 's-primary', conversation: 'c-alias', prompt: 'click' });
    const events = await readNdjson(res, async ev => {
      if (ev.type === 'tool_request') await postJson(bridge.base, '/v1/rpc', { id: ev.id, ok: false, error: 'Element not found' });
    });
    assert.equal(events[0].sessionId, 's-primary');
    assert.equal(events.find(e => e.type === 'done').answer, 'failed: Element not found');
  } finally {
    await bridge.close();
  }
});

test('internal endpoints require the per-turn secret and serve client tools', async () => {
  const checks = {};
  const adapter = fakeAdapter('fake', async ctx => {
    const url = `${ctx.bridgeUrl}/v1/internal/tools?turnId=${encodeURIComponent(ctx.turnId)}`;
    checks.withMaster = (await fetch(url, { headers: { 'X-Cortexa-Token': TOKEN } })).status;
    checks.wrongSecret = (await fetch(url, { headers: { 'X-Cortexa-Turn-Secret': 'nope' } })).status;
    const list = await fetch(url, { headers: { 'X-Cortexa-Turn-Secret': ctx.turnSecret } }).then(r => r.json());
    checks.tools = list.tools;
    const otherTurn = await fetch(`${ctx.bridgeUrl}/v1/internal/tools?turnId=turn_other`, { headers: { 'X-Cortexa-Turn-Secret': ctx.turnSecret } });
    checks.otherTurn = otherTurn.status;

    const call = await fetch(`${ctx.bridgeUrl}/v1/internal/tool`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Cortexa-Turn-Secret': ctx.turnSecret },
      body: JSON.stringify({ turnId: ctx.turnId, tool: 'my_tool', args: { a: 1 } })
    }).then(r => r.json());
    checks.call = call;
    const masterCall = await fetch(`${ctx.bridgeUrl}/v1/internal/tool`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Cortexa-Token': TOKEN },
      body: JSON.stringify({ turnId: ctx.turnId, tool: 'my_tool', args: {} })
    });
    checks.masterCall = masterCall.status;
    return { answer: 'done' };
  });
  const bridge = await startBridge([adapter]);
  try {
    const res = await postTurn(bridge.base, {
      prompt: 'x',
      tools: [{ name: 'my_tool', description: 'Custom tool', parameters: { type: 'object', properties: { a: { type: 'number' } } } }]
    });
    await readNdjson(res, async ev => {
      if (ev.type === 'tool_request') await postJson(bridge.base, '/v1/rpc', { id: ev.id, ok: true, result: { echoed: ev.args.a } });
    });
    assert.equal(checks.withMaster, 401);
    assert.equal(checks.wrongSecret, 401);
    assert.equal(checks.otherTurn, 401);
    assert.equal(checks.masterCall, 401);
    assert.deepEqual(checks.tools, [{ name: 'my_tool', description: 'Custom tool', parameters: { type: 'object', properties: { a: { type: 'number' } } } }]);
    assert.deepEqual(checks.call, { ok: true, result: { echoed: 1 } });
  } finally {
    await bridge.close();
  }
});

test('internal tools fall back to the static list when the client supplied none', async () => {
  let tools = null;
  const adapter = fakeAdapter('fake', async ctx => {
    tools = await fetch(`${ctx.bridgeUrl}/v1/internal/tools?turnId=${ctx.turnId}`, {
      headers: { 'X-Cortexa-Turn-Secret': ctx.turnSecret }
    }).then(r => r.json());
    return { answer: 'ok' };
  });
  const bridge = await startBridge([adapter]);
  try {
    await readNdjson(await postTurn(bridge.base, { prompt: 'x' }));
    assert.equal(tools.ok, true);
    assert.ok(tools.tools.some(t => t.name === 'page_text' && t.parameters && t.parameters.type === 'object'));
  } finally {
    await bridge.close();
  }
});

test('cancel requires an id, only aborts matching turns, and rejects pending tool calls', async () => {
  let toolError = null;
  const adapter = fakeAdapter('fake', async ctx => {
    try {
      await ctx.callBrowserTool('browser_wait', { ms: 100000 });
    } catch (err) {
      toolError = err;
      throw err;
    }
    return { answer: 'never' };
  });
  const bridge = await startBridge([adapter]);
  try {
    const res = await postTurn(bridge.base, { conversation: 'conv-cancel', prompt: 'wait' });
    let turnId = '';
    const results = {};
    const events = await readNdjson(res, async ev => {
      if (ev.type === 'hello') turnId = ev.turnId;
      if (ev.type === 'tool_request') {
        const empty = await postJson(bridge.base, '/v1/cancel', {});
        results.empty = { status: empty.status, body: await empty.json() };
        const other = await postJson(bridge.base, '/v1/cancel', { sessionId: 'someone-else', turnId: 'turn_nope' });
        results.other = await other.json();
        const match = await postJson(bridge.base, '/v1/cancel', { conversation: 'conv-cancel' });
        results.match = await match.json();
      }
    });
    assert.ok(turnId);
    assert.equal(results.empty.status, 400);
    assert.deepEqual({ ok: results.empty.body.ok, error: results.empty.body.error }, { ok: false, error: 'turnId or sessionId required' });
    assert.deepEqual(results.other, { ok: true, cancelled: 0 });
    assert.deepEqual(results.match, { ok: true, cancelled: 1 });
    assert.ok(events.some(e => e.type === 'aborted'));
    assert.ok(!events.some(e => e.type === 'done'));
    assert.equal(toolError && toolError.name, 'AbortError');
  } finally {
    await bridge.close();
  }
});

test('cancel by turnId aborts only that turn', async () => {
  const adapter = fakeAdapter('fake', ctx => new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve({ answer: `finished ${ctx.sessionId}` }), 400);
    ctx.signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    });
  }));
  const bridge = await startBridge([adapter]);
  try {
    const resA = await postTurn(bridge.base, { sessionId: 'A', prompt: 'a' });
    const resB = await postTurn(bridge.base, { sessionId: 'B', prompt: 'b' });
    const [eventsA, eventsB] = await Promise.all([
      readNdjson(resA, async ev => {
        if (ev.type === 'hello') await postJson(bridge.base, '/v1/cancel', { turnId: ev.turnId });
      }),
      readNdjson(resB)
    ]);
    assert.ok(eventsA.some(e => e.type === 'aborted'));
    assert.equal(eventsB.find(e => e.type === 'done').answer, 'finished B');
  } finally {
    await bridge.close();
  }
});

test('client disconnect aborts the turn signal', async () => {
  let resolveAborted;
  const aborted = new Promise(resolve => { resolveAborted = resolve; });
  const adapter = fakeAdapter('fake', ctx => new Promise((_, reject) => {
    ctx.emit({ type: 'delta', text: 'started' });
    ctx.signal.addEventListener('abort', () => {
      resolveAborted(true);
      reject(new DOMException('aborted', 'AbortError'));
    });
  }));
  const bridge = await startBridge([adapter]);
  try {
    const controller = new AbortController();
    const res = await postTurn(bridge.base, { prompt: 'x' }, { signal: controller.signal });
    const reader = res.body.getReader();
    await reader.read();
    controller.abort();
    const result = await Promise.race([aborted, new Promise(resolve => setTimeout(() => resolve(false), 3000))]);
    assert.equal(result, true);
  } finally {
    await bridge.close();
  }
});

test('origin and host checks', async () => {
  const bridge = await startBridge([fakeAdapter('fake')]);
  try {
    const evil = await rawRequest(bridge.port, { path: '/v1/health', headers: { Origin: 'https://evil.example' } });
    assert.equal(evil.status, 403);
    assert.equal(evil.headers['access-control-allow-origin'], undefined);

    const evilPreflight = await rawRequest(bridge.port, { method: 'OPTIONS', path: '/v1/turn', headers: { Origin: 'https://evil.example' } });
    assert.equal(evilPreflight.status, 403);

    const nullOrigin = await rawRequest(bridge.port, { path: '/v1/health', headers: { Origin: 'null' } });
    assert.equal(nullOrigin.status, 403);

    const ext = 'chrome-extension://abcdefghijklmnop';
    const ok = await rawRequest(bridge.port, { path: '/v1/models', headers: { Origin: ext, 'X-Cortexa-Token': TOKEN } });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers['access-control-allow-origin'], ext);

    const preflight = await rawRequest(bridge.port, { method: 'OPTIONS', path: '/v1/turn', headers: { Origin: ext } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers['access-control-allow-origin'], ext);
    assert.match(preflight.headers['access-control-allow-headers'], /X-Cortexa-Turn-Secret/);

    const rebinding = await rawRequest(bridge.port, { path: '/v1/health', headers: { Host: `evil.example:${bridge.port}` } });
    assert.equal(rebinding.status, 403);
    const wrongPort = await rawRequest(bridge.port, { path: '/v1/health', headers: { Host: '127.0.0.1:1' } });
    assert.equal(wrongPort.status, 403);
    const localhost = await rawRequest(bridge.port, { path: '/v1/health', headers: { Host: `localhost:${bridge.port}` } });
    assert.equal(localhost.status, 200);
  } finally {
    await bridge.close();
  }
});

test('unavailable providers, invalid model ids and bad JSON are rejected before streaming', async () => {
  const bridge = await startBridge([fakeAdapter('offline', null, { available: false }), fakeAdapter('online')]);
  try {
    const offline = await postTurn(bridge.base, { provider: 'offline', prompt: 'x' });
    assert.equal(offline.status, 400);
    assert.equal((await offline.json()).error, 'Provider "offline" is not available');

    const unknown = await postTurn(bridge.base, { provider: 'nope', prompt: 'x' });
    assert.equal(unknown.status, 400);
    assert.equal((await unknown.json()).error, 'Provider "nope" is not available');

    const badModel = await postTurn(bridge.base, { provider: 'online', model: 'x & calc.exe', prompt: 'x' });
    assert.equal(badModel.status, 400);
    assert.equal((await badModel.json()).error, 'Invalid model id');

    const badJson = await fetch(`${bridge.base}/v1/turn`, { method: 'POST', headers: AUTH, body: '{nope' });
    assert.equal(badJson.status, 400);

    const auto = await postTurn(bridge.base, { prompt: 'x' });
    const events = await readNdjson(auto);
    assert.equal(events[0].provider, 'online');
  } finally {
    await bridge.close();
  }

  const none = await startBridge([fakeAdapter('offline', null, { available: false })]);
  try {
    const res = await postTurn(none.base, { prompt: 'x' });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'No available backend: install claude / codex CLI or set XAI_API_KEY / DEEPSEEK_API_KEY');
  } finally {
    await none.close();
  }
});

test('adapter errors are emitted with message and code', async () => {
  const adapter = fakeAdapter('fake', async () => {
    throw Object.assign(new Error('CLI not logged in'), { code: 'cli_error' });
  });
  const bridge = await startBridge([adapter]);
  try {
    const events = await readNdjson(await postTurn(bridge.base, { prompt: 'x' }));
    const err = events.find(e => e.type === 'error');
    assert.deepEqual(err, { type: 'error', message: 'CLI not logged in', code: 'cli_error' });
  } finally {
    await bridge.close();
  }
});

test('registry caches detect() and resolves explicit ids strictly', async () => {
  let calls = 0;
  const adapter = { ...fakeAdapter('a'), detect: async () => { calls += 1; return true; } };
  const offline = fakeAdapter('b', null, { available: false });
  const registry = createRegistry([offline, adapter]);
  await registry.listProviders();
  await registry.listProviders();
  assert.equal((await registry.resolveAdapter()).id, 'a');
  assert.equal((await registry.resolveAdapter('a')).id, 'a');
  assert.equal(calls, 1);
  assert.equal(await registry.resolveAdapter('b'), null);
  assert.equal(await registry.resolveAdapter('missing'), null);
  assert.equal(await createRegistry([offline]).resolveAdapter(), null);

  const throwing = createRegistry([{ ...fakeAdapter('t'), detect: async () => { throw new Error('boom'); } }]);
  assert.equal(await throwing.resolveAdapter(), null);
});

test('windows argument quoting and model id validation', () => {
  assert.equal(quoteWindowsArg('simple'), 'simple');
  assert.equal(quoteWindowsArg(''), '""');
  assert.equal(quoteWindowsArg('two words'), '"two words"');
  assert.equal(quoteWindowsArg('a&b'), '"a&b"');
  assert.equal(quoteWindowsArg('say "hi"'), '"say \\"hi\\""');
  assert.equal(quoteWindowsArg('C:\\dir with space\\'), '"C:\\dir with space\\\\"');
  assert.equal(quoteWindowsArg('a\\"b c'), '"a\\\\\\"b c"');
  assert.equal(quoteWindowsArg('args=["C:\\x"]'), '"args=[\\"C:\\x\\"]"');
  assert.equal(quoteWindowsArg('C:\\no\\space'), 'C:\\no\\space');

  assert.ok(isValidModelId('claude-sonnet-4-6'));
  assert.ok(isValidModelId('openai/gpt-5.4:latest'));
  assert.ok(!isValidModelId('x & calc'));
  assert.ok(!isValidModelId('a"b'));
  assert.ok(!isValidModelId('a'.repeat(101)));
  assert.throws(() => validateModelId('bad model'), /Invalid model id/);
  assert.equal(validateModelId(''), '');
});

test('codex args: read-only sandbox, stdin prompt, per-turn secret, no double quotes', () => {
  const fresh = buildCodexArgs({ model: 'gpt-5.4', externalSessionId: '', turnId: 'turn_1', turnSecret: 'abc', bridgeUrl: 'http://127.0.0.1:7356' });
  assert.ok(!fresh.includes('--full-auto'));
  assert.deepEqual(fresh.slice(0, 5), ['exec', '--json', '--skip-git-repo-check', '-s', 'read-only']);
  assert.equal(fresh[fresh.length - 1], '-');
  assert.ok(fresh.includes("mcp_servers.cortexa.env.CORTEXA_TURN_SECRET='abc'"));
  assert.ok(!fresh.some(a => /CORTEXA_BRIDGE_TOKEN/.test(a)));
  assert.ok(fresh.some(a => /^mcp_servers\.cortexa\.args=\['.+mcp-server\.mjs'\]$/.test(a)));

  // Codex 每个 MCP server 单独问一次是否批准工具调用，approval_policy=never 关不掉
  assert.ok(fresh.some(a => a === "mcp_servers.cortexa.default_tools_approval_mode='approve'"));

  const resumed = buildCodexArgs({ model: '', externalSessionId: 'thread-123', turnId: 't', turnSecret: 's', bridgeUrl: 'u' });
  // resume 是 exec 的子命令，必须紧跟在 exec 后面（codex exec resume <session-id> -）
  assert.deepEqual(resumed.slice(0, 2), ['exec', 'resume']);
  assert.deepEqual(resumed.slice(-2), ['thread-123', '-']);
});

test('mcp-server: protocol negotiation, parse errors, tools/list and tools/call via per-turn secret', async () => {
  const mcpScript = path.join(BRIDGE_DIR, 'mcp-server.mjs');
  const src = fs.readFileSync(mcpScript, 'utf8');
  assert.doesNotMatch(src, /[^\x00-\x7f]/, 'mcp-server.mjs should be plain ASCII/UTF-8 English');

  const out = {};
  const adapter = fakeAdapter('fake', async ctx => {
    const child = spawn(process.execPath, [mcpScript], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, CORTEXA_BRIDGE_URL: ctx.bridgeUrl, CORTEXA_TURN_ID: ctx.turnId, CORTEXA_TURN_SECRET: ctx.turnSecret }
    });
    const rl = readline.createInterface({ input: child.stdout });
    const queue = [];
    const waiters = [];
    rl.on('line', line => {
      const msg = JSON.parse(line);
      if (waiters.length) waiters.shift()(msg); else queue.push(msg);
    });
    const next = () => new Promise(resolve => {
      if (queue.length) resolve(queue.shift()); else waiters.push(resolve);
    });
    const send = obj => child.stdin.write((typeof obj === 'string' ? obj : JSON.stringify(obj)) + '\n');
    try {
      send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
      out.init = await next();
      send({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
      out.initUnknown = await next();
      send('{not json');
      out.parseError = await next();
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
      out.list = await next();
      send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'client_tool', arguments: { q: 'hi' } } });
      out.call = await next();
    } finally {
      child.stdin.end();
      child.kill();
    }
    return { answer: 'mcp ok' };
  });
  const bridge = await startBridge([adapter]);
  try {
    const res = await postTurn(bridge.base, {
      prompt: 'x',
      tools: [{ name: 'client_tool', description: 'Client tool', parameters: { type: 'object', properties: { q: { type: 'string' } } } }]
    });
    const events = await readNdjson(res, async ev => {
      if (ev.type === 'tool_request') await postJson(bridge.base, '/v1/rpc', { id: ev.id, ok: true, result: `got ${ev.args.q}` });
    });
    assert.equal(events.find(e => e.type === 'done').answer, 'mcp ok');
    assert.equal(out.init.result.protocolVersion, '2025-03-26');
    assert.equal(out.init.result.serverInfo.version, PKG.version);
    assert.equal(out.initUnknown.result.protocolVersion, '2025-06-18');
    assert.equal(out.parseError.error.code, -32700);
    assert.equal(out.parseError.id, null);
    assert.deepEqual(out.list.result.tools, [{ name: 'client_tool', description: 'Client tool', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } }]);
    assert.deepEqual(out.call.result, { content: [{ type: 'text', text: 'got hi' }] });
  } finally {
    await bridge.close();
  }
});

test('grok adapter: native tool calling uses client tools and roundtrips through the bridge', async () => {
  const grokRequests = [];
  const fakeGrok = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    grokRequests.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (grokRequests.length === 1) {
      res.end(JSON.stringify({
        choices: [{
          message: {
            role: 'assistant',
            content: '',
            reasoning_content: 'Read the page text first',
            tool_calls: [{ id: 'g_1', type: 'function', function: { name: 'page_text', arguments: '{"maxChars":500}' } }]
          }
        }]
      }));
      return;
    }
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Grok finished reading: page looks fine.' } }] }));
  });
  await new Promise(resolve => fakeGrok.listen(0, '127.0.0.1', resolve));
  const grok = createGrokAdapter({ apiKey: 'xai-test', baseUrl: `http://127.0.0.1:${fakeGrok.address().port}/v1` });
  const bridge = await startBridge([grok]);
  try {
    const res = await fetch(`${bridge.base}/v1/turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-MAPUS-TOKEN': TOKEN },
      body: JSON.stringify({
        provider: 'grok',
        model: 'grok-3',
        prompt: 'Read the page',
        sessionId: 's1',
        tools: [{ name: 'page_text', description: 'Client page text', parameters: { type: 'object', properties: { maxChars: { type: 'number' } } } }]
      })
    });
    const events = await readNdjson(res, async ev => {
      if (ev.type === 'tool_request') {
        await postJson(bridge.base, '/v1/rpc', { id: ev.id, ok: true, result: { title: 'Demo', text: 'Hello Cortexa' } });
      }
    });
    assert.ok(events.some(e => e.type === 'tool_request' && e.tool === 'page_text'));
    assert.ok(events.some(e => e.type === 'reasoning'));
    assert.match(events.find(e => e.type === 'done').answer, /Grok finished reading/);
    assert.deepEqual(grokRequests[0].tools.map(t => t.function.name), ['page_text']);
    assert.equal(grokRequests[0].tools[0].function.description, 'Client page text');
    assert.match(grokRequests[0].messages[0].content, /Never use emoji/);
    assert.doesNotMatch(grokRequests[0].messages[0].content, /[\u4e00-\u9fff]/);
    const toolMsg = grokRequests[1].messages.find(m => m.role === 'tool');
    assert.match(toolMsg.content, /Hello Cortexa/);
  } finally {
    await bridge.close();
    await new Promise(resolve => fakeGrok.close(resolve));
  }
});

test('grok adapter stops when the turn is cancelled during a tool call', async () => {
  let grokCalls = 0;
  const fakeGrok = http.createServer(async (req, res) => {
    for await (const _ of req) { /* drain */ }
    grokCalls += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: '', tool_calls: [{ id: `g_${grokCalls}`, type: 'function', function: { name: 'page_text', arguments: '{}' } }] } }]
    }));
  });
  await new Promise(resolve => fakeGrok.listen(0, '127.0.0.1', resolve));
  const grok = createGrokAdapter({ apiKey: 'xai-test', baseUrl: `http://127.0.0.1:${fakeGrok.address().port}/v1` });
  const bridge = await startBridge([grok]);
  try {
    const res = await postTurn(bridge.base, { provider: 'grok', prompt: 'x', sessionId: 'g-cancel' });
    const events = await readNdjson(res, async ev => {
      if (ev.type === 'tool_request') await postJson(bridge.base, '/v1/cancel', { sessionId: 'g-cancel' });
    });
    assert.ok(events.some(e => e.type === 'aborted'));
    assert.equal(grokCalls, 1);
  } finally {
    await bridge.close();
    await new Promise(resolve => fakeGrok.close(resolve));
  }
});
