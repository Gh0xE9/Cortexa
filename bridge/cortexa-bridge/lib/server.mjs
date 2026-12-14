import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { BROWSER_TOOLS } from './tools.mjs';

const PKG_VERSION = (() => {
  try {
    const pkgPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../package.json');
    return JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version || '0.0.1';
  } catch (_) {
    return '0.0.1';
  }
})();
const MAX_SESSIONS = 200;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Mapus-Token, X-Cortexa-Token, Authorization'
};

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 16 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (err) { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

export function createBridgeServer({ registry, token = '', startedAt = Date.now() }) {
  const turns = new Map();       // turnId -> { aborter, emit, pendingRpc: Map<rpcId, {resolve, reject, timer}> }
  const sessions = new Map();    // sessionId -> { provider, externalSessionId }
  let activeTurnId = null;

  function checkAuth(req, res) {
    if (!token) return true;
    const got = req.headers['x-mapus-token'] || req.headers['x-cortexa-token'] || '';
    if (got === token) return true;
    sendJson(res, 401, { ok: false, error: 'Token 校验失败，请检查桥接 Token 是否一致' });
    return false;
  }

  function invokeBrowserTool(turnId, tool, args) {
    const turn = turns.get(turnId) || (activeTurnId ? turns.get(activeTurnId) : null);
    if (!turn) return Promise.reject(new Error('当前没有活跃的浏览器对话轮次'));
    const rpcId = `rpc_${crypto.randomBytes(6).toString('hex')}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        turn.pendingRpc.delete(rpcId);
        reject(new Error(`浏览器工具 ${tool} 执行超时 (60s)`));
      }, 60000);
      turn.pendingRpc.set(rpcId, { resolve, reject, timer });
      turn.emit({ type: 'tool_request', id: rpcId, tool, args: args || {} });
    });
  }

  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, CORS_HEADERS);
        res.end();
        return;
      }

      if (req.method === 'GET' && urlPath === '/v1/health') {
        sendJson(res, 200, {
          ok: true,
          name: 'cortexa-bridge',
          version: PKG_VERSION,
          authRequired: Boolean(token),
          uptimeMs: Date.now() - startedAt
        });
        return;
      }

      if (!checkAuth(req, res)) return;

      if (req.method === 'GET' && urlPath === '/v1/tools') {
        sendJson(res, 200, {
          ok: true,
          tools: BROWSER_TOOLS.map(t => ({ name: t.name, description: t.description }))
        });
        return;
      }

      if (req.method === 'GET' && urlPath === '/v1/models') {
        const list = await registry.listProviders();
        const firstReady = list.find(p => p.available) || list[0];
        sendJson(res, 200, {
          ok: true,
          current: firstReady ? { provider: firstReady.id, model: (firstReady.models[0] && firstReady.models[0].id) || '' } : null,
          providers: list
        });
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/rpc') {
        const body = await readJson(req);
        const rpcId = String(body.id || '');
        let matched = null;
        for (const turn of turns.values()) {
          if (turn.pendingRpc.has(rpcId)) {
            matched = turn;
            break;
          }
        }
        if (!matched) {
          sendJson(res, 404, { ok: false, error: '未找到对应的工具调用' });
          return;
        }
        const pending = matched.pendingRpc.get(rpcId);
        matched.pendingRpc.delete(rpcId);
        clearTimeout(pending.timer);
        if (body.ok === false) pending.reject(new Error(String(body.error || '浏览器工具执行失败')));
        else pending.resolve(body.result);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/internal/tool') {
        const body = await readJson(req);
        try {
          const result = await invokeBrowserTool(body.turnId, body.tool, body.args);
          sendJson(res, 200, { ok: true, result });
        } catch (err) {
          sendJson(res, 200, { ok: false, error: err.message });
        }
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/cancel') {
        const body = await readJson(req).catch(() => ({}));
        const targetId = body.turnId || activeTurnId;
        for (const [id, turn] of turns.entries()) {
          if (!targetId || id === targetId || body.sessionId === turn.sessionId) {
            turn.aborter.abort();
          }
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/turn') {
        const body = await readJson(req);
        const turnId = `turn_${crypto.randomBytes(6).toString('hex')}`;
        const sessionId = String(body.sessionId || `sess_${Date.now()}`);
        const adapter = await registry.resolveAdapter(body.provider);
        if (!adapter) {
          sendJson(res, 400, { ok: false, error: '没有可用的本地后端（请安装 claude / codex CLI 或设置 XAI_API_KEY）' });
          return;
        }

        res.writeHead(200, {
          ...CORS_HEADERS,
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-store',
          'Connection': 'keep-alive'
        });

        const emit = event => {
          if (res.writableEnded) return;
          try { res.write(JSON.stringify(event) + '\n'); } catch (_) { }
        };

        const aborter = new AbortController();
        const turn = { turnId, sessionId, aborter, emit, pendingRpc: new Map() };
        turns.set(turnId, turn);
        activeTurnId = turnId;

        req.on('close', () => {
          if (!res.writableEnded) aborter.abort();
        });

        emit({ type: 'hello', protocol: 1, sessionId, turnId, provider: adapter.id });

        const addr = server.address();
        const bridgeUrl = `http://127.0.0.1:${addr.port}`;
        const prevSession = sessions.get(sessionId);
        const externalSessionId = prevSession && prevSession.provider === adapter.id ? prevSession.externalSessionId : '';

        try {
          const result = await adapter.run({
            prompt: String(body.prompt || ''),
            history: Array.isArray(body.history) ? body.history : [],
            context: body.context || null,
            model: String(body.model || ''),
            sessionId,
            externalSessionId,
            turnId,
            bridgeUrl,
            bridgeToken: token,
            emit,
            callBrowserTool: (tool, args) => invokeBrowserTool(turnId, tool, args),
            signal: aborter.signal
          });
          if (result && result.externalSessionId) {
            if (sessions.size >= MAX_SESSIONS) {
              const oldest = sessions.keys().next().value;
              if (oldest !== undefined) sessions.delete(oldest);
            }
            sessions.set(sessionId, { provider: adapter.id, externalSessionId: result.externalSessionId });
          }
          emit({
            type: 'done',
            answer: (result && result.answer) || '',
            usage: (result && result.usage) || null
          });
        } catch (error) {
          if (error && error.name === 'AbortError') {
            emit({ type: 'aborted' });
          } else {
            emit({ type: 'error', message: (error && error.message) || String(error) });
          }
        } finally {
          for (const pending of turn.pendingRpc.values()) {
            clearTimeout(pending.timer);
            pending.reject(new Error('对话已结束'));
          }
          turn.pendingRpc.clear();
          turns.delete(turnId);
          if (activeTurnId === turnId) activeTurnId = null;
          if (!res.writableEnded) res.end();
        }
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Not found' });
    } catch (error) {
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: error.message || String(error) });
      else if (!res.writableEnded) res.end();
    }
  });

  return server;
}
