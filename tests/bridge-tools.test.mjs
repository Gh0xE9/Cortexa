import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BROWSER_TOOLS, sanitizeClientTools, staticToolDefinitions } from '../bridge/cortexa-bridge/lib/tools.mjs';
import { trimToolResult, MAX_RESULT_CHARS } from '../bridge/cortexa-bridge/lib/format.mjs';
import { formatPrompt } from '../bridge/cortexa-bridge/lib/prompt.mjs';
import { buildCodexArgs } from '../bridge/cortexa-bridge/lib/adapters/codex.mjs';
import { buildClaudeArgs } from '../bridge/cortexa-bridge/lib/adapters/claude.mjs';
import { createRegistry } from '../bridge/cortexa-bridge/lib/registry.mjs';
import { createBridgeServer } from '../bridge/cortexa-bridge/lib/server.mjs';

const BRIDGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bridge/cortexa-bridge');
const MCP_SCRIPT = path.join(BRIDGE_DIR, 'mcp-server.mjs');

// readOnlyHint / destructiveHint / idempotentHint / openWorldHint
const EXPECTED = {
  page_context: [true, false, true, false],
  dom_query: [true, false, true, false],
  page_text: [true, false, true, false],
  page_storage: [true, false, true, false],
  collect_endpoints: [true, false, true, false],
  browser_snapshot: [true, false, true, false],
  browser_network: [true, false, true, false],
  browser_console: [true, false, true, false],
  browser_wait: [true, false, true, false],
  browser_screenshot: [true, false, true, false],
  browser_tabs: [false, true, true, true],
  browser_navigate: [false, false, false, true],
  browser_click: [false, false, false, true],
  browser_type: [false, false, false, true],
  browser_key: [false, false, false, true],
  browser_scroll: [false, false, true, true],
  browser_hover: [false, false, true, true],
  browser_select: [false, false, true, true],
  browser_upload: [false, true, false, true],
  browser_dialog: [false, true, false, true],
  browser_emulate: [false, false, true, true],
  browser_eval: [false, true, false, true],
  probe_http: [false, false, false, true]
};

function annotationsOf(tool) {
  const a = tool.annotations || {};
  return [a.readOnlyHint, a.destructiveHint, a.idempotentHint, a.openWorldHint];
}

test('static tool list matches the authoritative manifest', () => {
  assert.deepEqual(Object.keys(EXPECTED).sort(), BROWSER_TOOLS.map(t => t.name).sort());
  assert.equal(BROWSER_TOOLS.length, 23);

  for (const tool of BROWSER_TOOLS) {
    const expected = EXPECTED[tool.name];
    assert.ok(expected, `unexpected tool ${tool.name}`);
    assert.deepEqual(annotationsOf(tool), expected, `annotations mismatch for ${tool.name}`);
    assert.equal(typeof tool.description, 'string');
    assert.ok(tool.description.length > 0);
    const schema = tool.inputSchema;
    assert.equal(schema.type, 'object');
    const tabId = schema.properties && schema.properties.tabId;
    assert.ok(tabId, `${tool.name} must accept tabId`);
    assert.equal(tabId.type, 'number');
  }
});

test('static tool definitions carry the annotations into the MCP payload', () => {
  const defs = staticToolDefinitions();
  const pageText = defs.find(d => d.name === 'page_text');
  assert.deepEqual(pageText.annotations, {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  });
  assert.ok(pageText.parameters.properties.tabId);
});

test('sanitizeClientTools keeps annotations and drops invalid tool names', () => {
  const tools = sanitizeClientTools([
    {
      name: 'page_text',
      description: 'Read page text',
      parameters: { type: 'object', properties: { maxChars: { type: 'number' } } },
      annotations: { readOnlyHint: true, destructiveHint: false }
    },
    { name: 'bad name!', description: 'dropped' },
    { name: 'page_text', description: 'duplicate' },
    { name: 'weird_tool', description: 'bad annotations', annotations: { readOnlyHint: 'yes' } },
    { name: 'plain_tool', description: 'no annotations' }
  ]);

  assert.deepEqual(tools.map(t => t.name), ['page_text', 'weird_tool', 'plain_tool']);
  // 只保留四个布尔字段，没声明的保持未声明（Codex 靠它判断要不要问用户）
  assert.deepEqual(tools[0].annotations, { readOnlyHint: true, destructiveHint: false });
  assert.equal(tools[0].annotations.idempotentHint, undefined);
  assert.equal(tools[0].annotations.openWorldHint, undefined);
  // 非布尔注解被丢掉
  assert.equal(tools[1].annotations, undefined);
  assert.equal(tools[2].annotations, undefined);
});

test('codex args approve the MCP tools automatically and resume right after exec', () => {
  const fresh = buildCodexArgs({
    model: 'gpt-5.4',
    externalSessionId: '',
    turnId: 'turn_1',
    turnSecret: 'abc',
    bridgeUrl: 'http://127.0.0.1:7356'
  });
  assert.ok(fresh.includes("mcp_servers.cortexa.default_tools_approval_mode='approve'"));
  assert.equal(fresh[0], 'exec');
  assert.equal(fresh[fresh.length - 1], '-');

  const resumed = buildCodexArgs({
    model: '',
    externalSessionId: 'thread-123',
    turnId: 't',
    turnSecret: 's',
    bridgeUrl: 'u'
  });
  assert.equal(resumed[0], 'exec');
  assert.equal(resumed[1], 'resume');
  assert.ok(resumed.indexOf('thread-123') > 1);
  assert.equal(resumed[resumed.length - 1], '-');
  assert.ok(resumed.includes("mcp_servers.cortexa.default_tools_approval_mode='approve'"));
});

test('claude args disable the built-in tools that bypass the extension gate', () => {
  const args = buildClaudeArgs({ model: '', resumeId: '', mcpFile: '/tmp/mcp.json' });
  const index = args.indexOf('--disallowedTools');
  assert.ok(index > -1, 'missing --disallowedTools');
  const disallowed = args[index + 1].split(',');
  for (const name of ['Bash', 'Read', 'Edit', 'Write', 'NotebookEdit', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Task', 'Agent', 'Skill', 'SlashCommand', 'Artifact']) {
    assert.ok(disallowed.includes(name), `${name} must be disallowed`);
  }
  // 浏览器工具要能自动跑，所以保留 bypassPermissions
  assert.ok(args.includes('bypassPermissions'));
});

test('structured trimming keeps oversized tool results valid JSON', () => {
  const huge = {
    blob: 'y'.repeat(200000),
    items: Array.from({ length: 400 }, (_, i) => ({ id: i, text: 'x'.repeat(2000) }))
  };
  const out = trimToolResult(huge);
  assert.equal(typeof out, 'string');
  assert.ok(out.length <= MAX_RESULT_CHARS, `result is ${out.length} chars`);
  assert.doesNotThrow(() => JSON.parse(out));
  assert.match(out, /truncated/);

  const small = { ok: true, text: 'short' };
  assert.equal(trimToolResult(small), JSON.stringify(small));
  assert.equal(trimToolResult('plain text'), 'plain text');
});

test('formatPrompt puts the system prompt in front', () => {
  const text = formatPrompt('do the thing', { url: 'https://example.com', title: 'Ex' }, [{ role: 'user', content: 'hi' }], false, 'SYSTEM RULES');
  assert.ok(text.startsWith('SYSTEM RULES'));
  assert.ok(text.indexOf('SYSTEM RULES') < text.indexOf('do the thing'));
  assert.ok(text.includes('[Active Browser Tab]'));
  assert.ok(text.includes('do the thing'));

  const plain = formatPrompt('do the thing', null, [], false);
  assert.ok(plain.startsWith('do the thing'));
});

test('mcp server exposes annotations in tools/list', async () => {
  const child = spawn(process.execPath, [MCP_SCRIPT], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, CORTEXA_BRIDGE_URL: 'http://127.0.0.1:1', CORTEXA_TURN_ID: '', CORTEXA_TURN_SECRET: '' }
  });
  const rl = readline.createInterface({ input: child.stdout });
  const queue = [];
  const waiters = [];
  rl.on('line', line => {
    const msg = JSON.parse(line);
    if (waiters.length) waiters.shift()(msg);
    else queue.push(msg);
  });
  const next = () => new Promise(resolve => {
    if (queue.length) resolve(queue.shift());
    else waiters.push(resolve);
  });
  try {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n');
    const msg = await next();
    const tools = msg.result.tools;
    assert.equal(tools.length, 23);
    const pageText = tools.find(t => t.name === 'page_text');
    assert.deepEqual(pageText.annotations, {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    });
    const evalTool = tools.find(t => t.name === 'browser_eval');
    assert.equal(evalTool.annotations.readOnlyHint, false);
    assert.equal(evalTool.annotations.destructiveHint, true);
    assert.ok(pageText.inputSchema.properties.tabId);
  } finally {
    child.stdin.end();
    child.kill();
  }
});

function rawRequest(port, { method = 'GET', path: p = '/', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (_) { }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

test('/v1/refresh re-probes providers and 403 responses carry a hint', async () => {
  let detects = 0;
  const adapter = {
    id: 'fake',
    name: 'Fake',
    detect: async () => { detects += 1; return true; },
    models: () => [{ id: 'fake-m1', name: 'Fake model' }],
    run: async () => ({ answer: 'ok' })
  };
  const registry = createRegistry([adapter]);
  const server = createBridgeServer({ registry, token: 'secret-token-123456' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const refresh = await fetch(`http://127.0.0.1:${port}/v1/refresh`, {
      method: 'POST',
      headers: { 'X-Cortexa-Token': 'secret-token-123456' }
    });
    assert.equal(refresh.status, 200);
    const body = await refresh.json();
    assert.equal(body.ok, true);
    assert.equal(body.providers[0].id, 'fake');
    assert.ok(detects >= 1);

    const unauth = await fetch(`http://127.0.0.1:${port}/v1/refresh`, { method: 'POST' });
    assert.equal(unauth.status, 401);

    const evil = await rawRequest(port, { path: '/v1/health', headers: { Host: `evil.example:${port}` } });
    assert.equal(evil.status, 403);
    assert.equal(evil.json.code, 'forbidden_host');
    assert.match(evil.json.hint, /127\.0\.0\.1/);
  } finally {
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});
