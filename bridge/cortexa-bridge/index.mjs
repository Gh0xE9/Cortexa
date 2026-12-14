#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRegistry } from './lib/registry.mjs';
import { createBridgeServer } from './lib/server.mjs';
import { killAllChildren } from './lib/spawn.mjs';

const args = new Map(
  process.argv.slice(2).map(a => {
    const raw = a.replace(/^--/, '');
    const eq = raw.indexOf('=');
    return eq === -1 ? [raw, 'true'] : [raw.slice(0, eq), raw.slice(eq + 1)];
  })
);

const PORT = Number(args.get('port') || process.env.CORTEXA_BRIDGE_PORT || 7356);
const TOKEN_FILE = path.join(os.homedir(), '.cortexa', 'bridge-token');

function loadOrCreateToken() {
  if (process.env.CORTEXA_BRIDGE_TOKEN) return process.env.CORTEXA_BRIDGE_TOKEN.trim();
  if (args.get('no-auth') === 'true') return '';
  try {
    if (fs.existsSync(TOKEN_FILE)) {
      const existing = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
      if (existing.length >= 16) return existing;
    }
  } catch (_) { }
  const fresh = crypto.randomBytes(24).toString('hex');
  try {
    fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
    fs.writeFileSync(TOKEN_FILE, fresh + '\n', { mode: 0o600 });
  } catch (_) { }
  return fresh;
}

const token = loadOrCreateToken();
const registry = createRegistry();
const server = createBridgeServer({ registry, token });

server.on('error', err => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`[cortexa-bridge] Port 127.0.0.1:${PORT} is already in use. Stop the existing process or pass --port=<PORT>.`);
  } else {
    console.error(`[cortexa-bridge] Server error: ${err && err.message ? err.message : err}`);
  }
  process.exit(1);
});

let shuttingDown = false;
const shutdown = () => {
  if (shuttingDown) {
    process.exit(0);
    return;
  }
  shuttingDown = true;
  console.log('[cortexa-bridge] Shutting down: aborting active turns and stopping child processes...');
  try { server.abortAllTurns(); } catch (_) { }
  try { killAllChildren(); } catch (_) { }
  server.close(() => process.exit(0));
  if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, '127.0.0.1', async () => {
  const providers = await registry.listProviders();
  const ready = providers.filter(p => p.available).map(p => p.id);
  console.log('');
  console.log('Cortexa Universal Bridge ready');
  console.log(`Bridge URL: http://127.0.0.1:${PORT}`);
  if (token) {
    console.log(`Bridge Token: ${token}`);
  } else {
    console.warn('');
    console.warn('**************************************************************************');
    console.warn('* WARNING: authentication is DISABLED (--no-auth).                        *');
    console.warn('* Any local process can drive your AI backends and your browser through  *');
    console.warn('* this bridge. Only use this for short local debugging sessions.         *');
    console.warn('**************************************************************************');
  }
  console.log(`Detected backends: ${ready.length ? ready.join(', ') : 'none (install claude / codex CLI or set XAI_API_KEY / DEEPSEEK_API_KEY)'}`);
  console.log('');
});
