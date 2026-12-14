const KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'debugger', 'default', 'def', 'del', 'delete', 'do', 'elif', 'else', 'enum',
  'export', 'extends', 'false', 'finally', 'fn', 'for', 'from', 'func',
  'function', 'go', 'if', 'impl', 'import', 'in', 'interface', 'is', 'lambda',
  'let', 'match', 'mut', 'new', 'nil', 'None', 'not', 'null', 'or', 'package',
  'pass', 'private', 'protected', 'pub', 'public', 'raise', 'readonly', 'return',
  'self', 'static', 'struct', 'super', 'switch', 'this', 'throw', 'trait',
  'true', 'True', 'False', 'try', 'type', 'typeof', 'undefined', 'use', 'var',
  'void', 'while', 'with', 'yield', 'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO',
  'UPDATE', 'DELETE', 'JOIN', 'LEFT', 'RIGHT', 'ORDER', 'BY', 'GROUP', 'LIMIT',
  'CREATE', 'TABLE', 'AND', 'OR', 'AS', 'ON', 'NOT', 'NULL'
]);

const HASH_COMMENT_LANGS = new Set([
  'py', 'python', 'sh', 'bash', 'zsh', 'shell', 'yaml', 'yml', 'toml', 'ruby', 'rb', 'r', 'powershell', 'ps1', ''
]);
const SLASH_COMMENT_LANGS = new Set([
  'js', 'javascript', 'jsx', 'ts', 'typescript', 'tsx', 'java', 'c', 'cpp', 'cc', 'cs', 'go', 'rust', 'rs', 'swift', 'kotlin', 'php', 'css', 'scss', 'less', 'jsonc', 'dart', ''
]);

const TOKEN_RE = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$-]*)(?=\s*\()|\b([A-Za-z_$][\w$]*)\b/g;

export function highlightCode(source, lang = '') {
  const code = String(source || '');
  if (!code || code.length > 16000) return [{ type: 'plain', text: code }];
  const lower = String(lang || '').toLowerCase();
  const allowHash = HASH_COMMENT_LANGS.has(lower);
  const allowSlash = SLASH_COMMENT_LANGS.has(lower);

  const tokens = [];
  let cursor = 0;
  TOKEN_RE.lastIndex = 0;
  let match;

  while ((match = TOKEN_RE.exec(code)) !== null) {
    const start = match.index;
    const raw = match[0];

    if (match[1]) {
      const isHash = raw.startsWith('#');
      const isSlash = raw.startsWith('//') || raw.startsWith('/*');
      const isUrlScheme = raw.startsWith('//') && start > 0 && code[start - 1] === ':';
      if ((isHash && !allowHash) || (isSlash && (!allowSlash || isUrlScheme))) {
        TOKEN_RE.lastIndex = start + (raw.startsWith('//') ? 2 : 1);
        continue;
      }
    }

    if (start > cursor) {
      tokens.push({ type: 'plain', text: code.slice(cursor, start) });
    }

    if (match[1]) {
      tokens.push({ type: 'comment', text: raw });
    } else if (match[2]) {
      tokens.push({ type: 'string', text: raw });
    } else if (match[3]) {
      tokens.push({ type: 'number', text: raw });
    } else if (match[4]) {
      tokens.push({ type: KEYWORDS.has(match[4]) ? 'keyword' : 'fn', text: raw });
    } else if (match[5]) {
      tokens.push({ type: KEYWORDS.has(match[5]) ? 'keyword' : 'plain', text: raw });
    } else {
      tokens.push({ type: 'plain', text: raw });
    }

    cursor = start + raw.length;
  }

  if (cursor < code.length) {
    tokens.push({ type: 'plain', text: code.slice(cursor) });
  }
  return tokens;
}
