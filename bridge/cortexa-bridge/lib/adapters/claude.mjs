import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { formatPrompt } from '../prompt.mjs';
import { spawnCli, killTree, probeCli, validateModelId, getCliWorkspace } from '../spawn.mjs';
import { BridgeError, abortError } from '../errors.mjs';

const MCP_SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../mcp-server.mjs');
const CLAUDE_BIN = process.env.CLAUDE_BIN || (process.platform === 'win32' ? 'claude.cmd' : 'claude');
const SESSION_ID_RE = /^[\w-]{1,200}$/;

export const claudeAdapter = {
  id: 'claude',
  name: 'Claude Code CLI',

  async detect() {
    return await probeCli(CLAUDE_BIN, ['--version']);
  },

  models() {
    return [
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
      { id: 'claude-opus-4-6', name: 'Claude Opus 4.6' },
      { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5' }
    ];
  },

  async run({ prompt, history, context, model, externalSessionId, turnId, turnSecret, bridgeUrl, emit, signal }) {
    validateModelId(model);
    if (signal && signal.aborted) throw abortError();
    const resumeId = externalSessionId && SESSION_ID_RE.test(externalSessionId) ? externalSessionId : '';
    const cwd = getCliWorkspace();

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cortexa-'));
    const mcpFile = path.join(tmpDir, 'mcp.json');
    const cleanupTmp = () => {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) { }
    };
    const mcpConfig = {
      mcpServers: {
        cortexa: {
          command: process.execPath,
          args: [MCP_SCRIPT],
          env: {
            CORTEXA_BRIDGE_URL: bridgeUrl,
            CORTEXA_TURN_ID: turnId,
            CORTEXA_TURN_SECRET: turnSecret || ''
          }
        }
      }
    };
    try {
      fs.writeFileSync(mcpFile, JSON.stringify(mcpConfig), { encoding: 'utf8', mode: 0o600 });
    } catch (err) {
      cleanupTmp();
      throw new BridgeError(`Failed to write MCP config: ${err.message}`, 'mcp_config_failed');
    }

    const args = [
      '-p',
      '--output-format', 'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--permission-mode', 'bypassPermissions',
      '--strict-mcp-config',
      '--mcp-config', mcpFile,
      '--disallowedTools', 'Bash,Edit,Write,NotebookEdit'
    ];
    if (model) args.push('--model', model);
    if (resumeId) args.push('--resume', resumeId);

    const fullPrompt = formatPrompt(prompt, context, history, Boolean(resumeId));

    return await new Promise((resolve, reject) => {
      let child;
      try {
        child = spawnCli(CLAUDE_BIN, args, { stdio: ['pipe', 'pipe', 'pipe'], cwd });
      } catch (err) {
        cleanupTmp();
        reject(new BridgeError(`Failed to start Claude Code: ${err.message}`, 'spawn_failed'));
        return;
      }

      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        if (signal) signal.removeEventListener('abort', onAbort);
        cleanupTmp();
        fn(value);
      };
      const onAbort = () => killTree(child);
      if (signal) signal.addEventListener('abort', onAbort, { once: true });

      let answer = '';
      let stderr = '';
      let errorMessage = '';
      let needSeparator = false;
      let capturedSession = resumeId;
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

        if (ev.session_id) capturedSession = ev.session_id;

        if (ev.type === 'stream_event' && ev.event) {
          const se = ev.event;
          if (se.type === 'message_start') {
            if (answer) needSeparator = true;
            return;
          }
          if (se.type === 'content_block_delta' && se.delta) {
            if (se.delta.type === 'text_delta' && se.delta.text) {
              let text = se.delta.text;
              if (needSeparator) {
                text = '\n\n' + text;
                needSeparator = false;
              }
              answer += text;
              emit({ type: 'delta', text });
            } else if (se.delta.type === 'thinking_delta' && se.delta.thinking) {
              emit({ type: 'reasoning', text: se.delta.thinking });
            }
          }
          return;
        }

        if (ev.type === 'result') {
          if (ev.usage) usage = ev.usage;
          if (ev.is_error) {
            errorMessage = String(ev.result || ev.subtype || 'Claude Code reported an error');
          } else if (typeof ev.result === 'string' && !answer) {
            answer = ev.result;
          }
        }
      });

      child.on('error', err => {
        finish(reject, new BridgeError(`Failed to start Claude Code: ${err.message}`, 'spawn_failed'));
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
            const detail = stderr.trim().slice(0, 300) || 'make sure the claude CLI is installed and logged in';
            finish(reject, new BridgeError(`Claude Code exited with code ${code}: ${detail}`, 'cli_exit'));
            return;
          }
        }
        finish(resolve, { answer, usage, externalSessionId: capturedSession });
      });

      child.stdin.end(fullPrompt);
    });
  }
};
