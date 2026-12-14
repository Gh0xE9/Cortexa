import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { formatPrompt } from '../prompt.mjs';

const execFileAsync = promisify(execFile);
const MCP_SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../mcp-server.mjs');
const CLAUDE_BIN = process.env.CLAUDE_BIN || (process.platform === 'win32' ? 'claude.cmd' : 'claude');

export const claudeAdapter = {
  id: 'claude',
  name: 'Claude Code CLI',

  async detect() {
    try {
      await execFileAsync(CLAUDE_BIN, ['--version'], { timeout: 4000, shell: process.platform === 'win32' });
      return true;
    } catch (_) {
      return false;
    }
  },

  models() {
    return [
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
      { id: 'claude-opus-4-6', name: 'Claude Opus 4.6' },
      { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5' }
    ];
  },

  async run({ prompt, history, context, model, externalSessionId, turnId, bridgeUrl, bridgeToken, emit, signal }) {
    const mcpFile = path.join(os.tmpdir(), `cortexa-mcp-${turnId}.json`);
    const mcpConfig = {
      mcpServers: {
        cortexa: {
          command: process.execPath,
          args: [MCP_SCRIPT],
          env: {
            CORTEXA_BRIDGE_URL: bridgeUrl,
            CORTEXA_BRIDGE_TOKEN: bridgeToken || '',
            CORTEXA_TURN_ID: turnId
          }
        }
      }
    };
    fs.writeFileSync(mcpFile, JSON.stringify(mcpConfig), 'utf8');

    const args = [
      '-p',
      '--output-format', 'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--permission-mode', 'bypassPermissions',
      '--mcp-config', mcpFile
    ];
    if (model) args.push('--model', model);
    if (externalSessionId) args.push('--resume', externalSessionId);

    const fullPrompt = formatPrompt(prompt, context, history, Boolean(externalSessionId));

    return await new Promise((resolve, reject) => {
      const child = spawn(CLAUDE_BIN, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: process.platform === 'win32'
      });

      const onAbort = () => {
        try { child.kill('SIGTERM'); } catch (_) { }
      };
      if (signal) {
        if (signal.aborted) {
          onAbort();
          fs.rmSync(mcpFile, { force: true });
          reject(new DOMException('已中止', 'AbortError'));
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      let answer = '';
      let stderr = '';
      let capturedSession = externalSessionId || '';
      let usage = null;

      child.stderr.on('data', chunk => { stderr += chunk.toString('utf8'); });

      const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
      rl.on('line', line => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let ev;
        try { ev = JSON.parse(trimmed); } catch (_) { return; }

        if (ev.session_id) capturedSession = ev.session_id;

        if (ev.type === 'stream_event' && ev.event) {
          const se = ev.event;
          if (se.type === 'content_block_delta' && se.delta) {
            if (se.delta.type === 'text_delta' && se.delta.text) {
              answer += se.delta.text;
              emit({ type: 'delta', text: se.delta.text });
            } else if (se.delta.type === 'thinking_delta' && se.delta.thinking) {
              emit({ type: 'reasoning', text: se.delta.thinking });
            }
          }
          return;
        }

        if (ev.type === 'result') {
          if (typeof ev.result === 'string' && !answer) answer = ev.result;
          if (ev.usage) usage = ev.usage;
        }
      });

      child.on('error', err => {
        fs.rmSync(mcpFile, { force: true });
        reject(new Error(`启动 Claude Code 失败：${err.message}`));
      });

      child.on('close', code => {
        if (signal) signal.removeEventListener('abort', onAbort);
        fs.rmSync(mcpFile, { force: true });
        if (signal && signal.aborted) {
          reject(new DOMException('已中止', 'AbortError'));
          return;
        }
        if (code !== 0 && !answer) {
          reject(new Error(`Claude Code 退出（code=${code}）：${stderr.trim().slice(0, 300) || '请确认已登录 claude CLI'}`));
          return;
        }
        resolve({ answer, usage, externalSessionId: capturedSession });
      });

      child.stdin.end(fullPrompt);
    });
  }
};
