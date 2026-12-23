// 工具结果裁剪：先逐个截断长字符串再序列化，仍然超限才退化成截断的纯文本。
// 目的：绝不能出现「从中间被切断的 JSON」，否则模型侧解析失败，整轮对话就废了。

export const MAX_RESULT_CHARS = 32000;
const TRUNCATION_MARK = '…[truncated]';
const PER_STRING_MAX = 4000;

function safeStringify(value) {
  try {
    const text = JSON.stringify(value === undefined ? null : value);
    return typeof text === 'string' ? text : null;
  } catch (_) {
    return null;
  }
}

/** 逐个截断对象里的长字符串，保留结构。 */
function trimStrings(value, seen = new WeakSet()) {
  if (typeof value === 'string') {
    return value.length > PER_STRING_MAX ? value.slice(0, PER_STRING_MAX) + TRUNCATION_MARK : value;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) return TRUNCATION_MARK;
    seen.add(value);
    return value.map(item => trimStrings(item, seen));
  }
  if (value && typeof value === 'object') {
    if (seen.has(value)) return TRUNCATION_MARK;
    seen.add(value);
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = trimStrings(item, seen);
    return out;
  }
  return value;
}

/** 结构性收缩：限制数组长度、键数量和单串长度。 */
function trimStructure(value, limit) {
  const perString = Math.max(64, Math.floor(limit / 20));
  const maxItems = 20;
  const maxKeys = 40;
  const walk = v => {
    if (typeof v === 'string') {
      return v.length > perString ? v.slice(0, perString) + TRUNCATION_MARK : v;
    }
    if (Array.isArray(v)) {
      const kept = v.slice(0, maxItems).map(walk);
      if (v.length > maxItems) kept.push(TRUNCATION_MARK);
      return kept;
    }
    if (v && typeof v === 'object') {
      const entries = Object.entries(v);
      const out = {};
      for (const [key, item] of entries.slice(0, maxKeys)) out[key] = walk(item);
      if (entries.length > maxKeys) out[TRUNCATION_MARK] = TRUNCATION_MARK;
      return out;
    }
    return v;
  };
  return walk(value);
}

/**
 * 把工具结果裁剪到 maxChars 以内，并保证返回的是合法 JSON（对象输入时）。
 * 字符串输入原样返回（过长时截断并加标记），避免把纯文本包成 JSON 字符串。
 */
export function trimToolResult(value, maxChars = MAX_RESULT_CHARS) {
  const limit = Math.max(512, Math.floor(Number(maxChars) || MAX_RESULT_CHARS));
  if (typeof value === 'string') {
    return value.length <= limit ? value : value.slice(0, Math.max(0, limit - TRUNCATION_MARK.length)) + TRUNCATION_MARK;
  }

  let text = safeStringify(value);
  if (text !== null && text.length <= limit) return text;

  const shrunk = trimStrings(value);
  text = safeStringify(shrunk);
  if (text !== null && text.length <= limit) return text;

  const flat = trimStructure(shrunk, limit);
  text = safeStringify(flat);
  if (text !== null && text.length <= limit) return text;

  // 还是超限：退化成截断的纯文本，但仍然是合法 JSON
  const raw = (text || '').slice(0, Math.max(64, limit));
  for (let size = raw.length; size > 0; size = Math.floor(size / 2)) {
    const candidate = safeStringify({ truncated: true, note: TRUNCATION_MARK, text: raw.slice(0, size) });
    if (candidate !== null && candidate.length <= limit) return candidate;
  }
  return '{"truncated":true}';
}
