#!/usr/bin/env node
import readline from 'node:readline';
import { BROWSER_TOOLS } from './lib/tools.mjs';

const BRIDGE_URL = (process.env.CORTEXA_BRIDGE_URL || 'http://127.0.0.1:7356').replace(/\/+$/, '');
const BRIDGE_TOKEN = process.env.CORTEXA_BRIDGE_TOKEN || '';
const TURN_ID = process.env.CORTEXA_TURN_ID || '';

function writeMessage(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

async function callBridgeTool(name, args) {
  const headers = { 'Content-Type': 'application/json' };
  if (BRIDGE_TOKEN) headers['X-MAPUS-TOKEN'] = BRIDGE_TOKEN;
  const res = await fetch(`${BRIDGE_URL}/v1/internal/tool`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ turnId: TURN_ID, tool: name, args: args || {} })
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || data.ok === false) {
    return {
      isError: true,
      content: [{ type: 'text', text: String(data.error || `工具调用失败 (HTTP ${res.status})`) }]
    };
  }
  const text = typeof data.result === 'string' ? data.result : JSON.stringify(data.result ?? { ok: true });
  return {
    content: [{ type: 'text', text: text.slice(0, 32000) }]
  };
}

async function handleRequest(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // Notification, no reply needed

  if (method === 'initialize') {
    writeMessage({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: (params && params.protocolVersion) || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'cortexa-browser', version: '0.0.1' }
      }
    });
    return;
  }

  if (method === 'ping') {
    writeMessage({ jsonrpc: '2.0', id, result: {} });
    return;
  }

  if (method === 'tools/list') {
    writeMessage({
      jsonrpc: '2.0',
      id,
      result: { tools: BROWSER_TOOLS }
    });
    return;
  }

  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    try {
      const result = await callBridgeTool(name, args);
      writeMessage({ jsonrpc: '2.0', id, result });
    } catch (error) {
      writeMessage({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: `桥接通信异常：${error.message}` }]
        }
      });
    }
    return;
  }

  writeMessage({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` }
  });
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', line => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const msg = JSON.parse(trimmed);
    handleRequest(msg).catch(err => {
      if (msg && msg.id !== undefined) {
        writeMessage({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: err.message } });
      }
    });
  } catch (_) { }
});
