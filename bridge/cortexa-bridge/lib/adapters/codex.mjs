import path from 'node:path';
import readline from 'node:readline';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { formatPrompt } from '../prompt.mjs';

const execFileAsync = promisify(execFile);
const MCP_SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../mcp-server.mjs');
const CODEX_BIN = process.env.CODEX_BIN || (process.platform === 'win32' ? 'codex.cmd' : 'codex');

function toTomlStr(value) {
  return JSON.stringify(String(value));
}

export const codexAdapter = {
  id: 'codex',
  name: 'Codex CLI',

  async detect() {
    try {
      await execFileAsync(CODEX_BIN, ['--version'], { timeout: 4000, shell: process.platform === 'win32' });
      return true;
    } catch (_) {
      return false;
    }
  },

  models() {
    return [
      { id: 'gpt-5.4', name: 'GPT-5.4' },
      { id: 'gpt-5.3-codex', name: 'GPT-5.3 Codex' },
      { id: 'o4-mini', name: 'o4-mini' }
    ];
  },

  async run({ prompt, history, context, model, externalSessionId, turnId, bridgeUrl, bridgeToken, emit, signal }) {
    const args = ['exec', '--json', '--skip-git-repo-check', '--full-auto'];
    if (model) args.push('-m', model);

    // Inject Cortexa MCP server dynamically via Codex -c overrides
    args.push(
      '-c', `mcp_servers.cortexa.command=${toTomlStr(process.execPath)}`,
      '-c', `mcp_servers.cortexa.args=[${toTomlStr(MCP_SCRIPT)}]`,
      '-c', `mcp_servers.cortexa.env.CORTEXA_BRIDGE_URL=${toTomlStr(bridgeUrl)}`,
      '-c', `mcp_servers.cortexa.env.CORTEXA_BRIDGE_TOKEN=${toTomlStr(bridgeToken || '')}`,
      '-c', `mcp_servers.cortexa.env.CORTEXA_TURN_ID=${toTomlStr(turnId)}`
    );

    if (externalSessionId) {
      args.push('resume', externalSessionId);
    }

    const fullPrompt = formatPrompt(prompt, context, history, Boolean(externalSessionId));

    return await new Promise((resolve, reject) => {
      const child = spawn(CODEX_BIN, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: process.platform === 'win32'
      });

      const onAbort = () => {
        try { child.kill('SIGTERM'); } catch (_) { }
      };
      if (signal) {
        if (signal.aborted) {
          onAbort();
          reject(new DOMException('已中止', 'AbortError'));
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      let answer = '';
      let stderr = '';
      let capturedThread = externalSessionId || '';
      let usage = null;

      child.stderr.on('data', chunk => { stderr += chunk.toString('utf8'); });

      const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
      rl.on('line', line => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let ev;
        try { ev = JSON.parse(trimmed); } catch (_) { return; }

        if (ev.type === 'thread.started' && ev.thread_id) {
          capturedThread = ev.thread_id;
          return;
        }
        if (ev.type === 'turn.completed' && ev.usage) {
          usage = ev.usage;
          return;
        }
        if (ev.type === 'item.completed' && ev.item) {
          const item = ev.item;
          if (item.type === 'reasoning' && item.text) {
            emit({ type: 'reasoning', text: item.text });
          } else if (item.type === 'agent_message' && item.text) {
            answer += (answer ? '\n' : '') + item.text;
            emit({ type: 'delta', text: item.text });
          }
        }
      });

      child.on('error', err => {
        reject(new Error(`启动 Codex CLI 失败：${err.message}`));
      });

      child.on('close', code => {
        if (signal) signal.removeEventListener('abort', onAbort);
        if (signal && signal.aborted) {
          reject(new DOMException('已中止', 'AbortError'));
          return;
        }
        if (code !== 0 && !answer) {
          reject(new Error(`Codex CLI 退出（code=${code}）：${stderr.trim().slice(0, 300) || '请确认已登录 codex CLI'}`));
          return;
        }
        resolve({ answer, usage, externalSessionId: capturedThread });
      });

      child.stdin.end(fullPrompt);
    });
  }
};
