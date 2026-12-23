// Deterministic visual chunking for silky gradient-fade streaming output.
// Active trailing chunks keep stable absolute indices as React keys so
// already-revealed words never re-animate, while older completed buckets
// collapse into plain text strings to keep DOM node count bounded.

const CHUNK_RE = /[\u4e00-\u9fff]{1,3}|[A-Za-z0-9_.-]+|\s+|[^\u4e00-\u9fffA-Za-z0-9_.-\s]+/g;
const BUCKET_SIZE = 48;
const ACTIVE_WINDOW = 32;

/* 中日韩与拉丁/数字的边界判定 —— 中文排版要求两者之间留白 */
const CJK_TAIL = /[\u3400-\u9fff\uf900-\ufaff]$/;
const CJK_HEAD = /^[\u3400-\u9fff\uf900-\ufaff]/;
const LATIN_TAIL = /[A-Za-z0-9]$/;
const LATIN_HEAD = /^[A-Za-z0-9]/;

export function needsSpaceBetween(prev, next) {
  if (!prev || !next) return false;
  return (CJK_TAIL.test(prev) && LATIN_HEAD.test(next))
    || (LATIN_TAIL.test(prev) && CJK_HEAD.test(next));
}

/**
 * 在中日韩与拉丁/数字相邻处分块之间补一个半角空格。
 * 空格挂在「后一个分块」的前面：增量流式时前缀分块的文本不会被改写，
 * 已揭示的内容不会重新触发动画。
 */
export function spaceChunks(chunks) {
  const out = [];
  for (let i = 0; i < chunks.length; i += 1) {
    out.push(i > 0 && needsSpaceBetween(chunks[i - 1], chunks[i]) ? ' ' + chunks[i] : chunks[i]);
  }
  return out;
}

/** 整段文本的中英混排间距处理（非流式路径使用） */
export function autospace(text) {
  const input = String(text || '');
  if (!input) return '';
  return spaceChunks(segmentStreamText(input)).join('');
}

export function segmentStreamText(text) {
  const input = String(text || '');
  if (!input) return [];
  const list = input.match(CHUNK_RE);
  return list || [input];
}

export function buildStreamParts(text) {
  const chunks = segmentStreamText(text);
  if (!chunks.length) return { buckets: [], live: [] };
  const spaced = spaceChunks(chunks);

  const liveStart = chunks.length > ACTIVE_WINDOW
    ? Math.floor((chunks.length - ACTIVE_WINDOW) / BUCKET_SIZE) * BUCKET_SIZE
    : 0;

  const buckets = [];
  for (let i = 0; i < liveStart; i += BUCKET_SIZE) {
    buckets.push({
      key: `b${i}`,
      text: spaced.slice(i, i + BUCKET_SIZE).join('')
    });
  }

  const live = [];
  for (let i = liveStart; i < chunks.length; i += 1) {
    live.push({
      key: `c${i}`,
      text: spaced[i]
    });
  }

  return { buckets, live };
}
