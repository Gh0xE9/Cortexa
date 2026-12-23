#!/usr/bin/env node
// Cortexa MCP server (stdio, newline-delimited JSON-RPC 2.0).
// Spawned per turn by the Claude Code / Codex adapters; forwards browser tool calls
// to the local bridge, authorized with the per-turn secret.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { staticToolDefinitions, sanitizeAnnotations } from './lib/tools.mjs';
import { trimToolResult } from './lib/format.mjs';

const BRIDGE_URL = (process.env.CORTEXA_BRIDGE_URL || 'http://127.0.0.1:7356').replace(/\/+$/, '');
const TURN_ID = process.env.CORTEXA_TURN_ID || '';
const TURN_SECRET = process.env.CORTEXA_TURN_SECRET || '';
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
// The bridge server allows a browser tool to run for 90s, so the MCP side has to wait longer.
const TOOL_CALL_TIMEOUT_MS = 95000;
const TOOL_LIST_TIMEOUT_MS = 10000;

const VERSION = (() => {
  try {
    const pkgPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'package.json');
    return JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version || '0.0.0';
  } catch (_) {
    return '0.0.0';
  }
})();

function writeMessage(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function bridgeHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (TURN_SECRET) headers['X-Cortexa-Turn-Secret'] = TURN_SECRET;
  return headers;
}

function staticTools() {
  return staticToolDefinitions().map(toMcpTool);
}

function toMcpTool(tool) {
  let schema = tool.parameters || tool.inputSchema;
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) schema = { type: 'object', properties: {} };
  if (!schema.type) schema = { type: 'object', ...schema };
  const out = { name: String(tool.name), description: String(tool.description || ''), inputSchema: schema };
  // Annotations are the only hint Codex uses to decide whether a call needs approval.
  const annotations = sanitizeAnnotations(tool.annotations);
  if (annotations) out.annotations = annotations;
  return out;
}

async function listTools() {
  try {
    const url = `${BRIDGE_URL}/v1/internal/tools?turnId=${encodeURIComponent(TURN_ID)}`;
    const res = await fetch(url, { headers: bridgeHeaders(), signal: AbortSignal.timeout(TOOL_LIST_TIMEOUT_MS) });
    const data = await res.json();
    if (res.ok && data && data.ok && Array.isArray(data.tools) && data.tools.length) {
      return data.tools.filter(t => t && t.name).map(toMcpTool);
    }
  } catch (_) { }
  return staticTools();
}

async function callBridgeTool(name, args) {
  const res = await fetch(`${BRIDGE_URL}/v1/internal/tool`, {
    method: 'POST',
    headers: bridgeHeaders(),
    body: JSON.stringify({ turnId: TURN_ID, tool: name, args: args || {} }),
    signal: AbortSignal.timeout(TOOL_CALL_TIMEOUT_MS)
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || data.ok === false) {
    return {
      isError: true,
      content: [{ type: 'text', text: String(data.error || `Tool call failed (HTTP ${res.status})`) }]
    };
  }
  const text = trimToolResult(data.result ?? { ok: true });
  return {
    content: [{ type: 'text', text }]
  };
}

async function handleRequest(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    writeMessage({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
    return;
  }
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // Notification, no reply needed

  if (method === 'initialize') {
    const requested = params && params.protocolVersion;
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : SUPPORTED_PROTOCOL_VERSIONS[0];
    writeMessage({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'cortexa-browser', version: VERSION }
      }
    });
    return;
  }

  if (method === 'ping') {
    writeMessage({ jsonrpc: '2.0', id, result: {} });
    return;
  }

  if (method === 'tools/list') {
    writeMessage({ jsonrpc: '2.0', id, result: { tools: await listTools() } });
    return;
  }

  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    if (typeof name !== 'string' || !name) {
      writeMessage({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Invalid params: tool name is required' } });
      return;
    }
    try {
      const result = await callBridgeTool(name, args);
      writeMessage({ jsonrpc: '2.0', id, result });
    } catch (error) {
      writeMessage({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: `Bridge communication error: ${error && error.message ? error.message : error}` }]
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
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch (_) {
    writeMessage({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  handleRequest(msg).catch(err => {
    if (msg && msg.id !== undefined && msg.id !== null) {
      writeMessage({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: err && err.message ? err.message : String(err) } });
    }
  });
});
