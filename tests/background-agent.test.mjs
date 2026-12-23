import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

globalThis.self = globalThis;

const store = {};
let connectListener = null;
let messageListener = null;
const tabs = { current: { id: 1, url: 'https://example.com/page', title: 'Example' } };
const browserCalls = [];
const runMarks = { begin: 0, end: 0 };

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
    get: async id => ({ ...tabs.current, id }),
    query: async () => [tabs.current]
  },
  cookies: { getAll: async () => [], set: async () => {} },
  runtime: {
    onConnect: { addListener(fn) { connectListener = fn; } },
    onMessage: { addListener(fn) { messageListener = fn; } },
    getPlatformInfo: async () => ({ os: 'win' })
  }
};

globalThis.CORTEXA_BROWSER = {
  beginRun() { runMarks.begin += 1; return runMarks.begin; },
  endRun() { runMarks.end += 1; },
  evaluate: async (tabId, expression) => { browserCalls.push({ fn: 'evaluate', expression }); return 2; },
  go: async (tabId, params) => { browserCalls.push({ fn: 'go', params }); return { ok: true, url: params.url }; },
  tabs: async (tabId, params) => { browserCalls.push({ fn: 'tabs', params }); return { ok: true }; }
};

require('../extension/background/common.js');
require('../extension/background/agent.js');
const agent = globalThis.CORTEXA_AGENT;

function setConfig(patch) {
  store.cortexa_agent = {
    enabled: true,
    backend: 'builtin',
    provider: 'custom',
    apiKey: 'sk-secret',
    model: 'test-model',
    streaming: false,
    autoContext: false,
    toolRounds: 5,
    ...patch
  };
}

async function startServer(handler) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch { body = null; }
    const entry = { url: req.url, headers: req.headers, body };
    requests.push(entry);
    await handler(entry, res, requests);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); })
  };
}

function json(res, payload, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

// Model that first asks for browser_eval, then answers with whatever the tool returned.
function evalThenAnswer(entry, res) {
  const messages = (entry.body && entry.body.messages) || [];
  const toolMsg = messages.find(m => m.role === 'tool');
  const user = [...messages].reverse().find(m => m.role === 'user');
  if (toolMsg) {
    json(res, { choices: [{ message: { role: 'assistant', content: `answer for ${user && user.content}: ${toolMsg.content}` }, finish_reason: 'stop' }] });
    return;
  }
  json(res, {
    choices: [{
      message: {
        role: 'assistant',
        content: '',
        tool_calls: [{ id: 'call_eval', type: 'function', function: { name: 'browser_eval', arguments: '{"expression":"1+1"}' } }]
      },
      finish_reason: 'tool_calls'
    }]
  });
}

function fakePort() {
  const posted = [];
  const waiters = [];
  let onMessage = null;
  let onDisconnect = null;
  const port = {
    name: 'cortexa-agent',
    postMessage(message) {
      posted.push(message);
      for (const waiter of [...waiters]) {
        if (waiter.match(message)) {
          waiters.splice(waiters.indexOf(waiter), 1);
          waiter.resolve(message);
        }
      }
    },
    onMessage: { addListener(fn) { onMessage = fn; } },
    onDisconnect: { addListener(fn) { onDisconnect = fn; } }
  };
  connectListener(port);
  return {
    posted,
    send: message => onMessage(message),
    disconnect: () => onDisconnect(),
    waitFor(match, timeout = 3000) {
      const existing = posted.find(match);
      if (existing) return Promise.resolve(existing);
      return new Promise((resolve, reject) => {
        const waiter = { match, resolve };
        waiters.push(waiter);
        setTimeout(() => reject(new Error('timed out waiting for port message')), timeout).unref?.();
      });
    }
  };
}

test('common: L() follows cortexa_lang preference', () => {
  const common = globalThis.CORTEXA_COMMON;
  assert.equal(common.L('中', 'en'), 'en');
  common.setLang('zh');
  assert.equal(common.L('中', 'en'), '中');
  common.setLang('en');
  assert.equal(common.L('中', 'en'), 'en');
  common.setLang('auto');
});

test('config: confirmRisky defaults to true', async () => {
  setConfig({});
  const config = await agent.readConfig();
  assert.equal(config.confirmRisky, true);
  assert.equal(config.dshUrl, 'http://127.0.0.1:7356');
});

test('tool definitions expose tabId on every tool and are bridge-ready', () => {
  const defs = agent.toolDefinitions();
  assert.ok(defs.length > 10);
  for (const def of defs) {
    assert.ok(def.name && def.description, def.name);
    assert.equal(def.parameters.properties.tabId.type, 'number', `${def.name} must accept tabId`);
  }
});

test('assessRisk classifies risky tools', async () => {
  setConfig({});
  assert.ok((await agent.assessRisk('browser_eval', { expression: '1' }, 1)).reason);
  assert.ok((await agent.assessRisk('browser_upload', { files: ['C:/a.txt'] }, 1)).reason);
  assert.ok((await agent.assessRisk('browser_tabs', { action: 'close', targetTabId: 3 }, 1)).reason);
  assert.equal(await agent.assessRisk('browser_tabs', { action: 'list' }, 1), null);
  assert.ok((await agent.assessRisk('page_storage', { storage: 'cookie', includeValues: true }, 1)).reason);
  assert.equal(await agent.assessRisk('page_storage', { storage: 'cookie' }, 1), null);
  assert.equal(await agent.assessRisk('probe_http', { path: '/api/list' }, 1), null);
  assert.equal(await agent.assessRisk('probe_http', { method: 'HEAD', path: 'https://example.com/x' }, 1), null);
  assert.ok((await agent.assessRisk('probe_http', { method: 'POST', path: '/api' }, 1)).reason);
  assert.ok((await agent.assessRisk('probe_http', { path: 'https://other.test/' }, 1)).reason);
  assert.ok((await agent.assessRisk('probe_http', { path: 'http://192.168.1.1/' }, 1)).reason);
  assert.ok((await agent.assessRisk('probe_http', { path: 'http://localhost:3000/' }, 1)).reason);
  assert.ok((await agent.assessRisk('probe_http', { path: 'http://[::1]/' }, 1)).reason);
  assert.equal(await agent.assessRisk('page_text', {}, 1), null);
});

test('executeTool: denied, no channel, allowed, and confirmRisky=false', async () => {
  setConfig({});
  browserCalls.length = 0;
  const denied = await agent.executeTool('browser_eval', { expression: '1' }, 1, { confirm: async () => false, confirmRisky: true });
  assert.equal(denied.ok, false);
  assert.match(denied.error, /User denied this action/);
  const noChannel = await agent.executeTool('browser_eval', { expression: '1' }, 1, { confirmRisky: true });
  assert.equal(noChannel.ok, false);
  assert.equal(browserCalls.length, 0, 'risky tool must not run without consent');

  let asked = null;
  const allowed = await agent.executeTool('browser_eval', { expression: '1' }, 1, { confirm: async info => { asked = info; return true; }, confirmRisky: true });
  assert.equal(allowed.ok, true);
  assert.equal(asked.tool, 'browser_eval');
  assert.ok(asked.reason);
  const bypass = await agent.executeTool('browser_eval', { expression: '1' }, 1, { confirmRisky: false });
  assert.equal(bypass.ok, true);
  assert.equal(browserCalls.filter(c => c.fn === 'evaluate').length, 2);
});

test('approvalMode supports review, auto, and turbo tiers', async () => {
  setConfig({});
  browserCalls.length = 0;

  // auto mode: routine browser_eval / POST HTTP / tab close run automatically, while high-risk upload & cookie values still require consent
  assert.equal(await agent.assessRisk('browser_eval', { expression: '1' }, 1, 'auto'), null);
  assert.equal(await agent.assessRisk('browser_tabs', { action: 'close', targetTabId: 3 }, 1, 'auto'), null);
  assert.equal(await agent.assessRisk('probe_http', { method: 'POST', path: '/api' }, 1, 'auto'), null);
  assert.ok((await agent.assessRisk('browser_upload', { files: ['C:/a.txt'] }, 1, 'auto')).reason);
  assert.ok((await agent.assessRisk('page_storage', { storage: 'cookie', includeValues: true }, 1, 'auto')).reason);
  assert.ok((await agent.assessRisk('probe_http', { path: 'http://127.0.0.1:8080/' }, 1, 'auto')).reason);

  const autoEval = await agent.executeTool('browser_eval', { expression: '1' }, 1, { approvalMode: 'auto' });
  assert.equal(autoEval.ok, true);
  const autoUploadBlocked = await agent.executeTool('browser_upload', { files: ['C:/a.txt'] }, 1, { approvalMode: 'auto' });
  assert.equal(autoUploadBlocked.ok, false);

  // turbo mode: all tools auto-approve with zero confirmation prompts
  assert.equal(await agent.assessRisk('browser_eval', { expression: '1' }, 1, 'turbo'), null);
  assert.equal(await agent.assessRisk('browser_upload', { files: ['C:/a.txt'] }, 1, 'turbo'), null);
  assert.equal(await agent.assessRisk('page_storage', { storage: 'cookie', includeValues: true }, 1, 'turbo'), null);
  assert.equal(await agent.assessRisk('probe_http', { path: 'http://127.0.0.1:8080/' }, 1, 'turbo'), null);

  let confirmCalled = false;
  const turboEval = await agent.executeTool('browser_eval', { expression: '1' }, 1, {
    approvalMode: 'turbo',
    confirm: async () => { confirmCalled = true; return false; }
  });
  assert.equal(turboEval.ok, true);
  assert.equal(confirmCalled, false);
});

test('executeTool rejects with AbortError when aborted while waiting for confirmation', async () => {
  setConfig({});
  const controller = new AbortController();
  const pending = agent.executeTool('browser_eval', { expression: '1' }, 1, {
    signal: controller.signal,
    confirmRisky: true,
    confirm: () => new Promise(() => {})
  });
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(pending, error => error.name === 'AbortError');
});

test('browser_navigate / browser_tabs open reject non-http(s) schemes', async () => {
  browserCalls.length = 0;
  for (const url of ['javascript:alert(1)', 'file:///C:/Windows/win.ini', 'chrome://settings', 'data:text/html,hi']) {
    const result = await agent.runTool('browser_navigate', { url }, 1);
    assert.match(String(result.error), /Only http\(s\) URLs/, url);
  }
  const opened = await agent.runTool('browser_tabs', { action: 'open', url: 'javascript:alert(1)' }, 1);
  assert.match(String(opened.error), /Only http\(s\) URLs/);
  assert.equal(browserCalls.length, 0);
  await agent.runTool('browser_navigate', { url: 'example.com/path' }, 1);
  await agent.runTool('browser_navigate', { url: 'localhost:3000' }, 1);
  assert.deepEqual(browserCalls.map(c => c.params.url), ['https://example.com/path', 'http://localhost:3000/']);
});

test('testConnection never sends the stored API key to an unsaved base URL', async () => {
  const server = await startServer((entry, res) => {
    json(res, { choices: [{ message: { role: 'assistant', content: 'pong' }, finish_reason: 'stop' }] });
  });
  try {
    setConfig({ baseUrl: `${server.base}/v1` });
    const same = await agent.testConnection({ model: 'test-model' });
    assert.equal(same.ok, true);
    assert.equal(server.requests.at(-1).headers.authorization, 'Bearer sk-secret');

    const other = await agent.testConnection({ baseUrl: `${server.base}/evil/v1`, apiKey: '', model: 'test-model' });
    assert.equal(other.ok, true);
    assert.equal(server.requests.at(-1).url, '/evil/v1/chat/completions');
    assert.equal(server.requests.at(-1).headers.authorization, undefined);

    const typed = await agent.testConnection({ baseUrl: `${server.base}/evil/v1`, apiKey: 'sk-typed', model: 'test-model' });
    assert.equal(typed.ok, true);
    assert.equal(server.requests.at(-1).headers.authorization, 'Bearer sk-typed');
  } finally {
    await server.close();
  }
});

test('SSE parser: error chunks, empty responses, leftover buffer and finish_reason=length', async () => {
  let mode = 'error';
  const server = await startServer((entry, res) => {
    if (mode === 'badjson') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('<html>nope</html>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    if (mode === 'error') {
      res.end('data: {"error":{"message":"quota exceeded"}}\n\n');
    } else if (mode === 'empty') {
      res.end('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
    } else {
      // No trailing newline: the final chunk must still be parsed.
      res.end('data: {"choices":[{"delta":{"content":"hel"}}]}\n\ndata: {"choices":[{"delta":{"content":"lo"},"finish_reason":"length"}]}');
    }
  });
  try {
    setConfig({ baseUrl: `${server.base}/v1`, streaming: true });
    const run = () => agent.converse({ tabId: 1, messages: [{ role: 'user', content: 'hi' }], emit: () => {} });
    await assert.rejects(run(), /quota exceeded/);
    mode = 'empty';
    await assert.rejects(run(), /Model returned an empty response/);
    mode = 'tail';
    const result = await run();
    assert.match(result.answer, /^hello/);
    assert.match(result.answer, /max token limit/);
    mode = 'badjson';
    setConfig({ baseUrl: `${server.base}/v1`, streaming: false });
    await assert.rejects(run(), /did not return valid JSON/);
  } finally {
    await server.close();
  }
});

test('port: risky tool asks the panel; denial is returned to the model', async () => {
  const server = await startServer(evalThenAnswer);
  try {
    setConfig({ baseUrl: `${server.base}/v1` });
    browserCalls.length = 0;
    const port = fakePort();
    port.send({ type: 'CHAT', requestId: 'r1', tabId: 1, messages: [{ role: 'user', content: 'q1' }] });
    const confirm = await port.waitFor(m => m.type === 'confirm');
    assert.equal(confirm.requestId, 'r1');
    assert.equal(confirm.tool, 'browser_eval');
    assert.deepEqual(confirm.args, { expression: '1+1' });
    assert.ok(confirm.id && confirm.reason);
    port.send({ type: 'CONFIRM', requestId: 'r1', id: confirm.id, allow: false });
    const done = await port.waitFor(m => m.type === 'done' && m.requestId === 'r1');
    assert.match(done.answer, /User denied this action/);
    const result = port.posted.find(m => m.type === 'tool_result');
    assert.equal(result.ok, false);
    assert.equal(browserCalls.length, 0);
    assert.equal(runMarks.begin, runMarks.end, 'browser run tracking must be closed');
  } finally {
    await server.close();
  }
});

test('port: approval runs the tool', async () => {
  const server = await startServer(evalThenAnswer);
  try {
    setConfig({ baseUrl: `${server.base}/v1` });
    browserCalls.length = 0;
    const port = fakePort();
    port.send({ type: 'CHAT', requestId: 'r2', tabId: 1, messages: [{ role: 'user', content: 'q2' }] });
    const confirm = await port.waitFor(m => m.type === 'confirm');
    port.send({ type: 'CONFIRM', requestId: 'r2', id: confirm.id, allow: true });
    const done = await port.waitFor(m => m.type === 'done' && m.requestId === 'r2');
    assert.match(done.answer, /"ok":true/);
    assert.equal(browserCalls.filter(c => c.fn === 'evaluate').length, 1);
  } finally {
    await server.close();
  }
});

test('port: ABORT only aborts the targeted request; disconnect aborts the rest', async () => {
  const server = await startServer(evalThenAnswer);
  try {
    setConfig({ baseUrl: `${server.base}/v1` });
    const port = fakePort();
    port.send({ type: 'CHAT', requestId: 'a', tabId: 1, messages: [{ role: 'user', content: 'qa' }] });
    port.send({ type: 'CHAT', requestId: 'b', tabId: 1, messages: [{ role: 'user', content: 'qb' }] });
    await port.waitFor(m => m.type === 'confirm' && m.requestId === 'a');
    const confirmB = await port.waitFor(m => m.type === 'confirm' && m.requestId === 'b');
    port.send({ type: 'ABORT', requestId: 'a' });
    await port.waitFor(m => m.type === 'aborted' && m.requestId === 'a');
    assert.ok(!port.posted.some(m => m.requestId === 'b' && (m.type === 'aborted' || m.type === 'done')));
    port.send({ type: 'CONFIRM', requestId: 'b', id: confirmB.id, allow: false });
    await port.waitFor(m => m.type === 'done' && m.requestId === 'b');

    const before = runMarks.end;
    port.send({ type: 'CHAT', requestId: 'c', tabId: 1, messages: [{ role: 'user', content: 'qc' }] });
    await port.waitFor(m => m.type === 'confirm' && m.requestId === 'c');
    port.disconnect();
    const deadline = Date.now() + 2000;
    while (runMarks.end === before && Date.now() < deadline) await new Promise(r => setTimeout(r, 10));
    assert.equal(runMarks.end, before + 1, 'disconnect must end the pending run');
    assert.equal(runMarks.begin, runMarks.end);
  } finally {
    await server.close();
  }
});

test('multi-model provider profile: save multiple models and switch active model', async () => {
  const sendMsg = payload => new Promise(resolve => {
    messageListener({ to: 'agent', ...payload }, {}, resolve);
  });

  const saved = await sendMsg({
    type: 'AGENT_PROFILE_SAVE',
    profile: {
      name: 'DeepSeek',
      provider: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-ds-123456789',
      model: 'deepseek-chat',
      models: ['deepseek-chat', 'deepseek-reasoner', 'deepseek-chat'],
      activate: true
    }
  });
  assert.equal(saved.ok, true);
  const profile = saved.profiles.find(p => p.id === saved.id);
  assert.deepEqual(profile.models, ['deepseek-chat', 'deepseek-reasoner']);
  assert.equal(profile.model, 'deepseek-chat');
  assert.equal(saved.config.model, 'deepseek-chat');

  const switched = await sendMsg({
    type: 'AGENT_PROFILE_ACTIVATE',
    id: saved.id,
    model: 'deepseek-reasoner'
  });
  assert.equal(switched.ok, true);
  assert.equal(switched.config.model, 'deepseek-reasoner');
  const updated = switched.profiles.find(p => p.id === saved.id);
  assert.equal(updated.model, 'deepseek-reasoner');
  assert.deepEqual(updated.models, ['deepseek-chat', 'deepseek-reasoner']);
});
