// Deterministic visual chunking for silky gradient-fade streaming output.
// Active trailing chunks keep stable absolute indices as React keys so
// already-revealed words never re-animate, while older completed buckets
// collapse into plain text strings to keep DOM node count bounded.

const CHUNK_RE = /[\u4e00-\u9fff]{1,3}|[A-Za-z0-9_.-]+|\s+|[^\u4e00-\u9fffA-Za-z0-9_.-\s]+/g;
const BUCKET_SIZE = 48;
const ACTIVE_WINDOW = 32;

export function segmentStreamText(text) {
  const input = String(text || '');
  if (!input) return [];
  const list = input.match(CHUNK_RE);
  return list || [input];
}

export function buildStreamParts(text) {
  const chunks = segmentStreamText(text);
  if (!chunks.length) return { buckets: [], live: [] };

  const liveStart = chunks.length > ACTIVE_WINDOW
    ? Math.floor((chunks.length - ACTIVE_WINDOW) / BUCKET_SIZE) * BUCKET_SIZE
    : 0;

  const buckets = [];
  for (let i = 0; i < liveStart; i += BUCKET_SIZE) {
    buckets.push({
      key: `b${i}`,
      text: chunks.slice(i, i + BUCKET_SIZE).join('')
    });
  }

  const live = [];
  for (let i = liveStart; i < chunks.length; i += 1) {
    live.push({
      key: `c${i}`,
      text: chunks[i]
    });
  }

  return { buckets, live };
}
