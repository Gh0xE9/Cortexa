
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'

globalThis.self = globalThis

function installChrome({ config, tab = { id: 1, url: 'https://target.test/admin', title: '后台' } } = {}) {
  const store = { cortexa_agent: config }
  globalThis.chrome = {
    storage: {
      local: {
        async get(key) {
          if (typeof key === 'string') return { [key]: store[key] }
          const out = {}
          for (const item of key || []) out[item] = store[item]
          return out
        },
        async set(patch) {
          Object.assign(store, patch)
        }
      }
    },
    tabs: {
      async get() {
        return tab
      },
      async query() {
        return [tab]
      }
    }
  }
  return store
}

async function startFakeBridge({ token = 'tok', failAuth = false, answer = 'Cortexa Bridge 的结论', name = 'cortexa-bridge', truncateStream = false } = {}) {
  const received = []
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    const authed = !failAuth && req.headers['x-cortexa-token'] === token
    if (url.pathname === '/v1/health') {
      const body = JSON.stringify({ ok: true, name, version: '2.0.0', protocol: 2, authRequired: true, uptimeMs: 1234 })
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) })
      res.end(body)
      return
    }
    if (url.pathname === '/v1/catalog') {
      received.push({ kind: 'catalog' })
      res.writeHead(404).end()
      return
    }
    if (url.pathname === '/v1/tools') {
      if (!authed) {
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: 'bad token' }))
        return
      }
      const body = JSON.stringify({ ok: true, tools: [{ name: 'page_context' }, { name: 'page_text' }] })
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) })
      res.end(body)
      return
    }
    if (url.pathname === '/v1/models') {
      if (!authed) {
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: 'bad token' }))
        return
      }
      const body = JSON.stringify({
        providers: [
          { id: 'deepseek', name: 'DeepSeek', available: true, models: ['deepseek-chat'] },
          { id: 'claude', name: 'Claude Code', available: false, models: ['sonnet'] },
          { id: 'codex', name: 'Codex (Not detected)', models: [] },
          { id: 'gemini', name: 'Gemini', models: ['gemini-2.5-pro'] }
        ]
      })
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) })
      res.end(body)
      return
    }
    if (url.pathname === '/v1/cancel') {
      received.push({ kind: 'cancel', body: await readBody(req) })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, cancelled: true }))
      return
    }
    if (url.pathname === '/v1/rpc') {
      received.push({ kind: 'rpc', body: await readBody(req), token: req.headers['x-cortexa-token'] })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
      return
    }
    if (url.pathname === '/v1/turn') {
      if (!authed) {
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: 'bad token' }))
        return
      }
      const body = await readBody(req)
      received.push({ kind: 'turn', body })
      res.writeHead(200, { 'content-type': 'application/x-ndjson' })
      const send = payload => res.write(JSON.stringify(payload) + '\n')
      send({ type: 'hello', protocol: 2, turnId: 'turn-42', sessionId: body.sessionId })
      send({ type: 'start' })
      send({ type: 'step', index: 1, total: 40, used: 0 })
      send({ type: 'reasoning', text: '先看现场', step: 1 })
      send({ type: 'tool_request', id: 'rpc1', tool: 'page_context', args: { tabId: 1 } })
      const deadline = Date.now() + 2000
      while (Date.now() < deadline) {
        const settled = received.find(item => item.kind === 'rpc' && item.body && item.body.id === 'rpc1')
        if (settled) break
        await new Promise(resolve => setTimeout(resolve, 10))
      }
      send({ type: 'delta', text: answer })
      if (truncateStream) {
        res.end()
        return
      }
      // Final terminal event without a trailing newline: must still be parsed.
      res.end(JSON.stringify({ type: 'done', answer }))
      return
    }
    res.writeHead(404).end()
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  return {
    base: `http://127.0.0.1:${port}`,
    received,
    close: () => new Promise(resolve => {
      server.closeAllConnections?.()
      server.close(resolve)
    })
  }
}

function readBody(req) {
  return new Promise(resolve => {
    const chunks = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      try {
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        resolve({ raw })
      }
    })
  })
}

const calls = []

await import('../extension/background/common.js')
await import('../extension/background/dsh-bridge.js')

function core() {
  return globalThis.CORTEXA_DSH
}

test('一轮对话：事件翻译 + tool_request 往返 + /v1/rpc 回传', async () => {
  const bridge = await startFakeBridge({ answer: '结论：存在未授权接口' })
  installChrome({ config: { backend: 'dsh', dshUrl: bridge.base, dshToken: 'tok' } })
  calls.length = 0
  globalThis.CORTEXA_AGENT = {
    buildContext: async () => ({ url: 'https://target.test/admin', title: '后台' }),
    toolDefinitions: () => [{ name: 'page_context', description: 'ctx', parameters: { type: 'object', properties: {} } }],
    executeTool: async (name, args, tabId, ctx) => {
      calls.push({ name, args, tabId, ctx })
      return { ok: true, title: '后台', total: 7 }
    }
  }
  const dshCore = core()
  try {
    const events = []
    const result = await dshCore.run({
      tabId: 1,
      messages: [{ role: 'user', content: '看看这个站' }],
      emit: event => events.push(event),
      confirm: async () => true
    })

    const types = events.map(event => event.type)
    assert.deepEqual(types, ['step', 'reasoning', 'tool', 'tool_result', 'delta'])
    assert.equal(events[2].name, 'page_context')
    assert.equal(events[2].args.tabId, 1)
    assert.equal(events[3].ok, true)
    assert.match(events[3].preview, /后台/)
    assert.match(result.answer, /未授权接口/)
    assert.equal(result.budget, 40)

    assert.equal(calls.length, 1)
    assert.equal(calls[0].name, 'page_context')
    assert.equal(typeof calls[0].ctx.confirm, 'function', '确认回调要透传给工具执行')
    const settle = bridge.received.find(item => item.kind === 'rpc')
    assert.ok(settle, '扩展必须把工具结果 POST 到 /v1/rpc')
    assert.equal(settle.token, 'tok')
    assert.equal(settle.body.id, 'rpc1')
    assert.equal(settle.body.ok, true)
    assert.equal(settle.body.turnId, 'turn-42')
    assert.deepEqual(settle.body.result, { ok: true, title: '后台', total: 7 })

    const turn = bridge.received.find(item => item.kind === 'turn')
    assert.equal(turn.body.prompt, '看看这个站')
    assert.deepEqual(turn.body.context, { url: 'https://target.test/admin', title: '后台' })
    assert.match(turn.body.conversation, /target\.test/)
    assert.equal(turn.body.sessionId, turn.body.conversation)
    assert.deepEqual(turn.body.tools.map(tool => tool.name), ['page_context'])
    assert.ok(turn.body.tools[0].parameters)
  } finally {
    await bridge.close()
  }
})

test('旧版 rpc 事件依然兼容，且没有 executeTool 时退回 runTool', async () => {
  const bridge = await startFakeBridge()
  installChrome({ config: { backend: 'dsh', dshUrl: bridge.base, dshToken: 'tok' } })
  let ran = 0
  globalThis.CORTEXA_AGENT = { buildContext: async () => null, runTool: async () => { ran += 1; return { ok: true } } }
  try {
    await core().run({ tabId: 1, messages: [{ role: 'user', content: 'hi' }], emit: () => {} })
    assert.equal(ran, 1)
    assert.ok(bridge.received.some(item => item.kind === 'rpc'))
  } finally {
    await bridge.close()
  }
})

test('历史消息只带在此之前的部分，最后一条用户消息作为 prompt', async () => {
  const bridge = await startFakeBridge()
  installChrome({ config: { backend: 'dsh', dshUrl: bridge.base, dshToken: 'tok' } })
  globalThis.CORTEXA_AGENT = { buildContext: async () => null, runTool: async () => ({ ok: true }) }
  const dshCore = core()
  try {
    await dshCore.run({
      tabId: 1,
      messages: [
        { role: 'user', content: '第一句' },
        { role: 'assistant', content: '第一答' },
        { role: 'user', content: '第二句' }
      ],
      emit: () => {}
    })
    const turn = bridge.received.find(item => item.kind === 'turn')
    assert.equal(turn.body.prompt, '第二句')
    assert.deepEqual(turn.body.history, [
      { role: 'user', content: '第一句' },
      { role: 'assistant', content: '第一答' }
    ])
  } finally {
    await bridge.close()
  }
})

test('显式 sessionId 优先作为会话归属', async () => {
  const bridge = await startFakeBridge()
  installChrome({ config: { backend: 'dsh', dshUrl: bridge.base, dshToken: 'tok' } })
  globalThis.CORTEXA_AGENT = { buildContext: async () => null, runTool: async () => ({ ok: true }) }
  const dshCore = core()
  try {
    await dshCore.run({
      tabId: 1,
      sessionId: 'sess-abc',
      messages: [{ role: 'user', content: 'hi' }],
      emit: () => {}
    })
    const turn = bridge.received.find(item => item.kind === 'turn')
    assert.equal(turn.body.conversation, 'sess-abc')
    assert.equal(turn.body.sessionId, 'sess-abc')
  } finally {
    await bridge.close()
  }
})

test('Token 不对时给出可操作的错误，而不是静默失败', async () => {
  const bridge = await startFakeBridge({ token: 'right' })
  installChrome({ config: { backend: 'dsh', dshUrl: bridge.base, dshToken: 'wrong' } })
  globalThis.CORTEXA_AGENT = { buildContext: async () => null, runTool: async () => ({ ok: true }) }
  const dshCore = core()
  try {
    await assert.rejects(
      () => dshCore.run({ tabId: 1, messages: [{ role: 'user', content: 'hi' }], emit: () => {} }),
      /invalid token/i
    )
  } finally {
    await bridge.close()
  }
})

test('桥没起来时提示检查 Cortexa Bridge 是否启动', async () => {
  installChrome({ config: { backend: 'dsh', dshUrl: 'http://127.0.0.1:9', dshToken: 'tok' } })
  globalThis.CORTEXA_AGENT = { buildContext: async () => null, runTool: async () => ({ ok: true }) }
  const dshCore = core()
  await assert.rejects(
    () => dshCore.run({ tabId: 1, messages: [{ role: 'user', content: 'hi' }], emit: () => {} }),
    /Cannot reach Cortexa Bridge/
  )
})

test('事件流没有终止事件就断开时报错', async () => {
  const bridge = await startFakeBridge({ truncateStream: true })
  installChrome({ config: { backend: 'dsh', dshUrl: bridge.base, dshToken: 'tok' } })
  globalThis.CORTEXA_AGENT = { buildContext: async () => null, runTool: async () => ({ ok: true }) }
  try {
    await assert.rejects(
      () => core().run({ tabId: 1, messages: [{ role: 'user', content: 'hi' }], emit: () => {} }),
      /Bridge stream ended unexpectedly/
    )
  } finally {
    await bridge.close()
  }
})

test('主动中止只对这一轮上报 cancel（带 turnId / sessionId）并抛 AbortError', async () => {
  const bridge = await startFakeBridge()
  installChrome({ config: { backend: 'dsh', dshUrl: bridge.base, dshToken: 'tok' } })
  globalThis.CORTEXA_AGENT = {
    buildContext: async () => null,
    runTool: () => new Promise(() => {})
  }
  const dshCore = core()
  try {
    const controller = new AbortController()
    const running = dshCore.run({
      tabId: 1,
      sessionId: 'sess-cancel',
      messages: [{ role: 'user', content: 'hi' }],
      emit: () => {},
      signal: controller.signal
    })
    await new Promise(resolve => setTimeout(resolve, 150))
    controller.abort()
    await assert.rejects(() => running, error => error.name === 'AbortError')
    const deadline = Date.now() + 1000
    while (Date.now() < deadline && !bridge.received.some(item => item.kind === 'cancel')) {
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    await new Promise(resolve => setTimeout(resolve, 50))
    const cancels = bridge.received.filter(item => item.kind === 'cancel')
    assert.equal(cancels.length, 1, '中止后应只通知桥停掉这一轮一次')
    assert.equal(cancels[0].body.turnId, 'turn-42')
    assert.equal(cancels[0].body.sessionId, 'sess-cancel')
    assert.equal(cancels[0].body.reason, 'user')
  } finally {
    await bridge.close()
  }
})

test('cancel() 只取消指定会话', async () => {
  const bridge = await startFakeBridge()
  installChrome({ config: { backend: 'dsh', dshUrl: bridge.base, dshToken: 'tok' } })
  try {
    assert.equal(await core().cancel(), false)
    assert.equal(await core().cancel({ sessionId: 'sess-x', turnId: 't-1' }), true)
    const cancels = bridge.received.filter(item => item.kind === 'cancel')
    assert.equal(cancels.length, 1)
    assert.deepEqual(
      { turnId: cancels[0].body.turnId, sessionId: cancels[0].body.sessionId },
      { turnId: 't-1', sessionId: 'sess-x' }
    )
  } finally {
    await bridge.close()
  }
})

test('连通性测试走 /v1/tools，能分辨健康检查、Token 与工具数量', async () => {
  const bridge = await startFakeBridge({ token: 'tok' })
  installChrome({ config: { backend: 'dsh', dshUrl: bridge.base, dshToken: 'tok' } })
  const dshCore = core()
  try {
    const ok = await dshCore.testConnection(null)
    assert.equal(ok.ok, true)
    assert.equal(ok.tools, 2)
    assert.equal(ok.protocol, 2)
    assert.ok(!bridge.received.some(item => item.kind === 'catalog'), '不应再请求 /v1/catalog')

    const bad = await dshCore.testConnection({ dshToken: 'nope' })
    assert.equal(bad.ok, false)
    assert.match(bad.error, /token/i)
  } finally {
    await bridge.close()
  }
})

test('健康检查名字不对时拒绝，旧名 dsh-mapus 仍兼容', async () => {
  const legacy = await startFakeBridge({ name: 'dsh-mapus' })
  installChrome({ config: { backend: 'dsh', dshUrl: legacy.base, dshToken: 'tok' } })
  try {
    assert.equal((await core().testConnection(null)).ok, true)
  } finally {
    await legacy.close()
  }
  const other = await startFakeBridge({ name: 'something-else' })
  installChrome({ config: { backend: 'dsh', dshUrl: other.base, dshToken: 'tok' } })
  try {
    const result = await core().testConnection(null)
    assert.equal(result.ok, false)
    assert.match(result.error, /not a Cortexa Bridge/)
  } finally {
    await other.close()
  }
})

test('listModels 隐藏不可用 / 未检测到的提供方', async () => {
  const bridge = await startFakeBridge({ token: 'tok' })
  installChrome({ config: { backend: 'dsh', dshUrl: bridge.base, dshToken: 'tok' } })
  try {
    const result = await core().listModels(null)
    assert.equal(result.ok, true)
    assert.deepEqual(result.providers.map(p => p.id), ['deepseek', 'gemini'])
  } finally {
    await bridge.close()
  }
})

test('默认桥接地址是 7356', async () => {
  installChrome({ config: {} })
  const config = await core().readConfig()
  assert.equal(config.dshUrl, 'http://127.0.0.1:7356')
})
