import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { BROWSER_TOOLS, sanitizeClientTools, staticToolDefinitions } from './tools.mjs';
import { isValidModelId } from './spawn.mjs';
import { abortError, isAbortError } from './errors.mjs';

export const PROTOCOL_VERSION = 2;

export const PKG_VERSION = (() => {
  try {
    const pkgPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../package.json');
    return JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version || '0.0.0';
  } catch (_) {
    return '0.0.0';
  }
})();

const MAX_SESSIONS = 200;
const MAX_BODY_BYTES = 16 * 1024 * 1024;
// 工具自身允许跑 60s，服务端必须比它更宽裕，否则会先于工具失败
const TOOL_TIMEOUT_MS = 90000;
// 单个 turn 的最长运行时间，防止侧边栏无限等待
const DEFAULT_TURN_TIMEOUT_MS = 15 * 60 * 1000;
function turnTimeoutMs() {
  const raw = Number(process.env.CORTEXA_TURN_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TURN_TIMEOUT_MS;
}
const ALLOWED_HEADERS = 'Content-Type, X-Cortexa-Token, X-Mapus-Token, X-Cortexa-Turn-Secret';
const NO_BACKEND_MESSAGE = 'No available backend: install claude / codex CLI or set XAI_API_KEY / DEEPSEEK_API_KEY';

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function headerValue(req, name) {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] || '' : String(v || '');
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on('data', chunk => {
      if (failed) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        failed = true;
        reject(Object.assign(new Error('Payload too large'), { status: 413, code: 'payload_too_large' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (failed) return;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch (_) {
        reject(Object.assign(new Error('Invalid JSON'), { status: 400, code: 'invalid_json' }));
      }
    });
    req.on('error', reject);
  });
}

function corsHeaders(origin) {
  if (!origin) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    Vary: 'Origin'
  };
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    ...extraHeaders,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

export function createBridgeServer({ registry, token = '', startedAt = Date.now() }) {
  const turns = new Map();       // turnId -> { turnId, sessionId, secret, aborter, emit, tools, pendingRpc }
  const sessions = new Map();    // sessionId -> { provider, externalSessionId }

  function invokeBrowserTool(turnId, tool, args) {
    const turn = turns.get(String(turnId || ''));
    if (!turn) return Promise.reject(Object.assign(new Error('No active turn for this tool call'), { code: 'unknown_turn' }));
    if (typeof tool !== 'string' || !tool) return Promise.reject(Object.assign(new Error('Tool name is required'), { code: 'bad_request' }));
    const signal = turn.aborter.signal;
    if (signal.aborted) return Promise.reject(abortError());

    const rpcId = `rpc_${crypto.randomBytes(8).toString('hex')}`;
    return new Promise((resolve, reject) => {
      let timer = null;
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        turn.pendingRpc.delete(rpcId);
      };
      const onAbort = () => {
        cleanup();
        reject(abortError());
      };
      timer = setTimeout(() => {
        cleanup();
        reject(Object.assign(new Error(`Browser tool ${tool} timed out after ${Math.round(TOOL_TIMEOUT_MS / 1000)}s`), { code: 'tool_timeout' }));
      }, TOOL_TIMEOUT_MS);
      signal.addEventListener('abort', onAbort, { once: true });
      turn.pendingRpc.set(rpcId, {
        resolve: value => { cleanup(); resolve(value); },
        reject: error => { cleanup(); reject(error); }
      });
      turn.emit({ type: 'tool_request', id: rpcId, tool, args: args && typeof args === 'object' ? args : {} });
    });
  }

  function authorizeTurn(req, turnId) {
    const turn = turns.get(String(turnId || ''));
    const secret = headerValue(req, 'x-cortexa-turn-secret');
    if (!turn || !secret) return null;
    return safeEqual(secret, turn.secret) ? turn : null;
  }

  function checkAuth(req) {
    if (!token) return true;
    const got = headerValue(req, 'x-cortexa-token') || headerValue(req, 'x-mapus-token');
    if (!got) return false;
    return safeEqual(got, token);
  }

  function hostAllowed(req) {
    const addr = server.address();
    const port = addr && typeof addr === 'object' ? addr.port : 0;
    const host = headerValue(req, 'host').toLowerCase();
    return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
  }

  const server = http.createServer(async (req, res) => {
    let cors = {};
    const send = (status, data) => sendJson(res, status, data, cors);

    try {
      // DNS rebinding protection.
      if (!hostAllowed(req)) {
        sendJson(res, 403, {
          ok: false,
          error: 'Forbidden host',
          code: 'forbidden_host',
          hint: 'The bridge only accepts 127.0.0.1 or localhost. Set the bridge address in Cortexa settings back to http://127.0.0.1:7356.'
        });
        return;
      }

      // Only the Chrome extension (or non-browser local clients without Origin) may talk to the bridge.
      const origin = req.headers.origin;
      if (origin !== undefined && !(typeof origin === 'string' && origin.startsWith('chrome-extension://'))) {
        sendJson(res, 403, {
          ok: false,
          error: 'Forbidden origin',
          code: 'forbidden_origin',
          hint: 'Only the Cortexa extension (chrome-extension://) may drive the bridge. Remove any web page origin from the bridge settings.'
        });
        return;
      }
      cors = corsHeaders(origin || '');

      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const urlPath = url.pathname;

      if (req.method === 'OPTIONS') {
        const headers = { ...cors, 'Access-Control-Max-Age': '600' };
        if (origin && req.headers['access-control-request-private-network']) {
          headers['Access-Control-Allow-Private-Network'] = 'true';
        }
        res.writeHead(204, headers);
        res.end();
        return;
      }

      if (req.method === 'GET' && urlPath === '/v1/health') {
        send(200, {
          ok: true,
          name: 'cortexa-bridge',
          version: PKG_VERSION,
          protocol: PROTOCOL_VERSION,
          authRequired: Boolean(token),
          uptimeMs: Date.now() - startedAt
        });
        return;
      }

      // Internal endpoints used by mcp-server.mjs: authorized with the per-turn secret.
      if (req.method === 'POST' && urlPath === '/v1/internal/tool') {
        const body = await readJson(req);
        const turn = authorizeTurn(req, body.turnId);
        if (!turn) {
          send(401, { ok: false, error: 'Invalid turn id or turn secret', code: 'unauthorized' });
          return;
        }
        try {
          const result = await invokeBrowserTool(turn.turnId, body.tool, body.args);
          send(200, { ok: true, result });
        } catch (err) {
          send(200, {
            ok: false,
            error: isAbortError(err) ? 'Turn aborted' : (err && err.message) || String(err),
            code: isAbortError(err) ? 'aborted' : (err && err.code) || 'tool_error'
          });
        }
        return;
      }

      if (req.method === 'GET' && urlPath === '/v1/internal/tools') {
        const turn = authorizeTurn(req, url.searchParams.get('turnId'));
        if (!turn) {
          send(401, { ok: false, error: 'Invalid turn id or turn secret', code: 'unauthorized' });
          return;
        }
        send(200, { ok: true, tools: turn.tools.length ? turn.tools : staticToolDefinitions() });
        return;
      }

      if (!checkAuth(req)) {
        send(401, { ok: false, error: 'Invalid bridge token. Make sure the token in Cortexa settings matches the bridge token.', code: 'unauthorized' });
        return;
      }

      if (req.method === 'GET' && (urlPath === '/v1/tools' || urlPath === '/v1/catalog')) {
        send(200, {
          ok: true,
          tools: BROWSER_TOOLS.map(t => ({ name: t.name, description: t.description }))
        });
        return;
      }

      if (req.method === 'GET' && urlPath === '/v1/models') {
        const list = await registry.listProviders();
        const firstReady = list.find(p => p.available);
        send(200, {
          ok: true,
          current: firstReady
            ? { provider: firstReady.id, model: (firstReady.models[0] && firstReady.models[0].id) || '' }
            : null,
          providers: list
        });
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/refresh') {
        registry.invalidate();
        const list = await registry.listProviders();
        send(200, { ok: true, providers: list });
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/rpc') {
        const body = await readJson(req);
        const rpcId = String(body.id || '');
        let pending = null;
        for (const turn of turns.values()) {
          if (turn.pendingRpc.has(rpcId)) {
            pending = turn.pendingRpc.get(rpcId);
            break;
          }
        }
        if (!pending) {
          send(404, { ok: false, error: 'No pending tool call with this id', code: 'unknown_rpc' });
          return;
        }
        if (body.ok === false) {
          pending.reject(Object.assign(new Error(String(body.error || 'Browser tool failed')), { code: 'tool_error' }));
        } else {
          pending.resolve(body.result);
        }
        send(200, { ok: true });
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/cancel') {
        const body = await readJson(req).catch(() => ({}));
        const turnId = body.turnId ? String(body.turnId) : '';
        const sessionRaw = body.sessionId || body.conversation;
        const sessionId = sessionRaw ? String(sessionRaw) : '';
        if (!turnId && !sessionId) {
          send(400, { ok: false, error: 'turnId or sessionId required', code: 'bad_request' });
          return;
        }
        let cancelled = 0;
        for (const turn of turns.values()) {
          const matches = (turnId && turn.turnId === turnId) || (sessionId && turn.sessionId === sessionId);
          if (matches && !turn.aborter.signal.aborted) {
            turn.aborter.abort();
            cancelled += 1;
          }
        }
        send(200, { ok: true, cancelled });
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/turn') {
        const body = await readJson(req);
        const sessionId = String(body.sessionId || body.conversation || `sess_${Date.now()}`).slice(0, 200);
        const requestedProvider = body.provider ? String(body.provider) : '';
        const model = body.model ? String(body.model) : '';
        if (model && !isValidModelId(model)) {
          send(400, { ok: false, error: 'Invalid model id', code: 'invalid_model' });
          return;
        }
        const adapter = await registry.resolveAdapter(requestedProvider || undefined);
        if (!adapter) {
          send(400, requestedProvider
            ? { ok: false, error: `Provider "${requestedProvider}" is not available`, code: 'provider_unavailable' }
            : { ok: false, error: NO_BACKEND_MESSAGE, code: 'no_backend' });
          return;
        }

        const turnId = `turn_${crypto.randomBytes(8).toString('hex')}`;
        const turnSecret = crypto.randomBytes(24).toString('hex');
        const tools = sanitizeClientTools(body.tools);

        res.writeHead(200, {
          ...cors,
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-store',
          'Connection': 'keep-alive'
        });

        const emit = event => {
          if (res.writableEnded || res.destroyed) return;
          try { res.write(JSON.stringify(event) + '\n'); } catch (_) { }
        };

        const aborter = new AbortController();
        const turn = { turnId, sessionId, secret: turnSecret, aborter, emit, tools, pendingRpc: new Map(), timedOut: false };
        turns.set(turnId, turn);

        // 看门狗：turn 跑太久就中止并报错，别让侧边栏一直空等
        const turnLimitMs = turnTimeoutMs();
        const turnTimer = setTimeout(() => {
          if (aborter.signal.aborted) return;
          turn.timedOut = true;
          emit({ type: 'error', message: `Turn timed out after ${Math.round(turnLimitMs / 1000)}s`, code: 'turn_timeout' });
          aborter.abort();
        }, turnLimitMs);
        if (typeof turnTimer.unref === 'function') turnTimer.unref();

        // Abort when the client goes away before the turn finished.
        res.on('close', () => {
          if (!res.writableFinished) aborter.abort();
        });

        emit({ type: 'hello', protocol: PROTOCOL_VERSION, sessionId, turnId, provider: adapter.id });

        const addr = server.address();
        const bridgeUrl = `http://127.0.0.1:${addr.port}`;
        const prevSession = sessions.get(sessionId);
        const externalSessionId = prevSession && prevSession.provider === adapter.id ? prevSession.externalSessionId : '';

        try {
          const result = await adapter.run({
            prompt: String(body.prompt || ''),
            systemPrompt: typeof body.systemPrompt === 'string' ? body.systemPrompt : '',
            history: Array.isArray(body.history) ? body.history : [],
            context: body.context && typeof body.context === 'object' ? body.context : null,
            model,
            maxSteps: Number(body.maxSteps) > 0 ? Number(body.maxSteps) : undefined,
            tools: tools.length ? tools : null,
            sessionId,
            externalSessionId,
            turnId,
            turnSecret,
            bridgeUrl,
            emit,
            callBrowserTool: (tool, args) => invokeBrowserTool(turnId, tool, args),
            signal: aborter.signal
          });
          if (aborter.signal.aborted) {
            emit({ type: 'aborted' });
          } else {
            if (result && result.externalSessionId) {
              sessions.delete(sessionId);
              if (sessions.size >= MAX_SESSIONS) {
                const oldest = sessions.keys().next().value;
                if (oldest !== undefined) sessions.delete(oldest);
              }
              sessions.set(sessionId, { provider: adapter.id, externalSessionId: result.externalSessionId });
            }
            emit({
              type: 'done',
              answer: (result && result.answer) || '',
              usage: (result && result.usage) || null,
              exhausted: Boolean(result && result.exhausted)
            });
          }
        } catch (error) {
          if (isAbortError(error) || aborter.signal.aborted) {
            // 超时中止时看门狗已经发过 error 事件了，不要再补一条 aborted
            if (!turn.timedOut) emit({ type: 'aborted' });
          } else {
            const event = { type: 'error', message: (error && error.message) || String(error) };
            if (error && typeof error.code === 'string' && error.code) event.code = error.code;
            emit(event);
          }
        } finally {
          clearTimeout(turnTimer);
          for (const pending of Array.from(turn.pendingRpc.values())) {
            pending.reject(Object.assign(new Error('Turn finished'), { code: 'turn_finished' }));
          }
          turn.pendingRpc.clear();
          turns.delete(turnId);
          if (!res.writableEnded) res.end();
        }
        return;
      }

      send(404, { ok: false, error: 'Not found', code: 'not_found' });
    } catch (error) {
      if (!res.headersSent) {
        send(error && error.status ? error.status : 500, {
          ok: false,
          error: (error && error.message) || String(error),
          code: (error && error.code) || 'internal_error'
        });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  server.abortAllTurns = () => {
    for (const turn of turns.values()) {
      if (!turn.aborter.signal.aborted) turn.aborter.abort();
    }
  };
  server.activeTurnCount = () => turns.size;

  return server;
}
