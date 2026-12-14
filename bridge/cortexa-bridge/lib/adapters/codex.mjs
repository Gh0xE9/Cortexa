import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { formatPrompt } from '../prompt.mjs';
import { spawnCli, killTree, probeCli, validateModelId, getCliWorkspace } from '../spawn.mjs';
import { BridgeError, abortError } from '../errors.mjs';

const MCP_SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../mcp-server.mjs');
const CODEX_BIN = process.env.CODEX_BIN || (process.platform === 'win32' ? 'codex.cmd' : 'codex');
const SESSION_ID_RE = /^[\w-]{1,200}$/;

/**
 * TOML string for `codex -c key=value`. Literal strings ('...') are preferred: they need
 * no escaping and contain no double quotes, which keeps the Windows command line simple.
 */
export function toTomlStr(value) {
  const s = String(value);
  if (!/['\r\n\u0000-\u001f]/.test(s)) return `'${s}'`;
  return JSON.stringify(s);
}

export function buildCodexArgs({ model, externalSessionId, turnId, turnSecret, bridgeUrl }) {
  const args = ['exec', '--json', '--skip-git-repo-check', '-s', 'read-only'];
  if (model) args.push('-m', model);
  args.push(
    '-c', `mcp_servers.cortexa.command=${toTomlStr(process.execPath)}`,
    '-c', `mcp_servers.cortexa.args=[${toTomlStr(MCP_SCRIPT)}]`,
    '-c', `mcp_servers.cortexa.env.CORTEXA_BRIDGE_URL=${toTomlStr(bridgeUrl)}`,
    '-c', `mcp_servers.cortexa.env.CORTEXA_TURN_ID=${toTomlStr(turnId)}`,
    '-c', `mcp_servers.cortexa.env.CORTEXA_TURN_SECRET=${toTomlStr(turnSecret || '')}`
  );
  // '-' makes codex read the prompt from stdin.
  if (externalSessionId) args.push('resume', externalSessionId, '-');
  else args.push('-');
  return args;
}

export const codexAdapter = {
  id: 'codex',
  name: 'Codex CLI',

  async detect() {
    return await probeCli(CODEX_BIN, ['--version']);
  },

  models() {
    return [
      { id: 'gpt-5.4', name: 'GPT-5.4' },
      { id: 'gpt-5.3-codex', name: 'GPT-5.3 Codex' },
      { id: 'o4-mini', name: 'o4-mini' }
    ];
  },

  async run({ prompt, history, context, model, externalSessionId, turnId, turnSecret, bridgeUrl, emit, signal }) {
    validateModelId(model);
    if (signal && signal.aborted) throw abortError();
    const resumeId = externalSessionId && SESSION_ID_RE.test(externalSessionId) ? externalSessionId : '';
    const cwd = getCliWorkspace();
    const args = buildCodexArgs({ model, externalSessionId: resumeId, turnId, turnSecret, bridgeUrl });
    const fullPrompt = formatPrompt(prompt, context, history, Boolean(resumeId));

    return await new Promise((resolve, reject) => {
      let child;
      try {
        child = spawnCli(CODEX_BIN, args, { stdio: ['pipe', 'pipe', 'pipe'], cwd });
      } catch (err) {
        reject(new BridgeError(`Failed to start Codex CLI: ${err.message}`, 'spawn_failed'));
        return;
      }

      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        if (signal) signal.removeEventListener('abort', onAbort);
        fn(value);
      };
      const onAbort = () => killTree(child);
      if (signal) signal.addEventListener('abort', onAbort, { once: true });

      let answer = '';
      let stderr = '';
      let errorMessage = '';
      let capturedThread = resumeId;
      let usage = null;

      child.stderr.on('data', chunk => {
        if (stderr.length < 8000) stderr += chunk.toString('utf8');
      });
      child.stdin.on('error', () => { });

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
        if (ev.type === 'turn.completed') {
          if (ev.usage) usage = ev.usage;
          return;
        }
        if (ev.type === 'turn.failed') {
          errorMessage = String((ev.error && ev.error.message) || 'Codex turn failed');
          return;
        }
        if (ev.type === 'error') {
          if (ev.message) errorMessage = String(ev.message);
          return;
        }
        if (ev.type === 'item.completed' && ev.item) {
          const item = ev.item;
          if (item.type === 'reasoning' && item.text) {
            emit({ type: 'reasoning', text: item.text });
          } else if (item.type === 'agent_message' && item.text) {
            const text = (answer ? '\n\n' : '') + item.text;
            answer += text;
            emit({ type: 'delta', text });
          }
        }
      });

      child.on('error', err => {
        finish(reject, new BridgeError(`Failed to start Codex CLI: ${err.message}`, 'spawn_failed'));
      });

      child.on('close', code => {
        if (signal && signal.aborted) {
          finish(reject, abortError());
          return;
        }
        if (!answer) {
          if (errorMessage) {
            finish(reject, new BridgeError(errorMessage, 'cli_error'));
            return;
          }
          if (code !== 0) {
            const detail = stderr.trim().slice(0, 300) || 'make sure the codex CLI is installed and logged in';
            finish(reject, new BridgeError(`Codex CLI exited with code ${code}: ${detail}`, 'cli_exit'));
            return;
          }
        }
        finish(resolve, { answer, usage, externalSessionId: capturedThread });
      });

      child.stdin.end(fullPrompt);
    });
  }
};
