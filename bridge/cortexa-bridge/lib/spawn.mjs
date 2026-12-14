import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { BridgeError } from './errors.mjs';

const IS_WIN = process.platform === 'win32';
const WIN_NEEDS_QUOTES = /[\s"&|<>^();,]/;
const MODEL_ID_RE = /^[\w.:\/-]{1,100}$/;
const activeChildren = new Set();

/**
 * Quote a single argument following the MSVCRT command line parsing rules.
 * Arguments without whitespace or shell metacharacters are passed through.
 */
export function quoteWindowsArg(value) {
  const s = String(value ?? '');
  if (s === '') return '""';
  if (!WIN_NEEDS_QUOTES.test(s)) return s;
  let out = '"';
  let backslashes = 0;
  for (const ch of s) {
    if (ch === '\\') {
      backslashes += 1;
      continue;
    }
    if (ch === '"') {
      out += '\\'.repeat(backslashes * 2 + 1) + '"';
    } else {
      out += '\\'.repeat(backslashes) + ch;
    }
    backslashes = 0;
  }
  out += '\\'.repeat(backslashes * 2) + '"';
  return out;
}

export function buildWindowsCommandLine(bin, args = []) {
  return [bin, ...args].map(quoteWindowsArg).join(' ');
}

export function isValidModelId(model) {
  return typeof model === 'string' && MODEL_ID_RE.test(model);
}

export function validateModelId(model) {
  if (!model) return '';
  if (!isValidModelId(model)) throw new BridgeError('Invalid model id', 'invalid_model');
  return model;
}

export function getCliWorkspace() {
  const dir = path.join(os.homedir(), '.cortexa', 'workspace');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Spawn a CLI safely.
 * - win32: every argument is quoted (MSVCRT rules) and the joined command line is run
 *   through cmd.exe (needed for .cmd shims) with a hidden window.
 * - POSIX: no shell, own process group (so killTree can terminate descendants).
 */
export function spawnCli(bin, args = [], options = {}) {
  const child = IS_WIN
    ? spawn(buildWindowsCommandLine(bin, args), [], { ...options, shell: true, windowsHide: true })
    : spawn(bin, args, { ...options, shell: false, detached: true });
  activeChildren.add(child);
  const forget = () => activeChildren.delete(child);
  child.once('exit', forget);
  child.once('error', forget);
  return child;
}

export function killTree(child) {
  if (!child || !child.pid) return;
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (IS_WIN) {
    try {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.on('error', () => {
        try { child.kill(); } catch (_) { }
      });
    } catch (_) {
      try { child.kill(); } catch (_) { }
    }
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch (_) {
    try { child.kill('SIGTERM'); } catch (_) { }
  }
}

export function killAllChildren() {
  for (const child of Array.from(activeChildren)) killTree(child);
}

/** Resolve true when `bin args...` exits with code 0 within the timeout. */
export function probeCli(bin, args = ['--version'], timeoutMs = 4000) {
  return new Promise(resolve => {
    let child;
    try {
      child = spawnCli(bin, args, { stdio: 'ignore' });
    } catch (_) {
      resolve(false);
      return;
    }
    let settled = false;
    const finish = ok => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => {
      killTree(child);
      finish(false);
    }, timeoutMs);
    child.once('error', () => finish(false));
    child.once('close', code => finish(code === 0));
  });
}
