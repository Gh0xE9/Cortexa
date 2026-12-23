import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStreamParts, spaceChunks, needsSpaceBetween } from '../src/sidepanel/stream.js';

const ZH = '这一页的性能瓶颈，需要先读取渲染的行数。目前正在读取渲染行数，再决定是虚拟滚动还是分页。';
const EN = 'The page performance bottleneck requires reading the rendered row count first, then deciding between virtual scrolling and pagination.';

/**
 * 逐字喂入，收集每一轮所有分块的 key → 文本映射。
 * 返回「非末尾分块被改写」的次数：末尾分块是流式增长的尾巴，
 * 它变化是正常的；其它分块一旦定型就不该再变，否则已读文本会被改写。
 */
function replay(text) {
  const seen = new Map();
  let rewritten = 0;
  let tailChanges = 0;
  const examples = [];
  for (let len = 1; len <= text.length; len += 1) {
    const { buckets, live } = buildStreamParts(text.slice(0, len));
    const current = new Map();
    for (const bucket of buckets) current.set(bucket.key, bucket.text);
    for (const seg of live) current.set(seg.key, seg.text);
    const tailKey = live.length ? live[live.length - 1].key : '';
    for (const [key, value] of current) {
      if (!seen.has(key)) continue;
      if (seen.get(key) === value) continue;
      if (key === tailKey) {
        tailChanges += 1;
        continue;
      }
      rewritten += 1;
      if (examples.length < 3) examples.push({ key, from: seen.get(key), to: value, at: len });
    }
    for (const [key, value] of current) seen.set(key, value);
  }
  return { rewritten, tailChanges, examples };
}

test('流式分块：已定型分块的文本不会被改写（中文）', () => {
  const result = replay(ZH);
  assert.equal(result.rewritten, 0, `中文流式里有 ${result.rewritten} 次已定型分块被改写：${JSON.stringify(result.examples)}`);
  assert.ok(result.tailChanges > 0, '末尾分块应当随流式增长');
});

test('流式分块：已定型分块的文本不会被改写（英文）', () => {
  const result = replay(EN);
  assert.equal(result.rewritten, 0, `英文流式里有 ${result.rewritten} 次已定型分块被改写：${JSON.stringify(result.examples)}`);
  assert.ok(result.tailChanges > 0, '末尾分块应当随流式增长');
});

test('流式分块：折叠成桶的旧内容一旦成型就不再变化', () => {
  const long = 'word '.repeat(200) + 'end.';
  const seenBuckets = new Map();
  for (let len = 1; len <= long.length; len += 1) {
    const { buckets } = buildStreamParts(long.slice(0, len));
    for (const bucket of buckets) {
      if (seenBuckets.has(bucket.key)) {
        assert.equal(seenBuckets.get(bucket.key), bucket.text, `桶 ${bucket.key} 的文本被改写`);
      }
      seenBuckets.set(bucket.key, bucket.text);
    }
  }
  assert.ok(seenBuckets.size > 0, '长文本应当触发分桶折叠');
});

test('中英混排：空格挂在后一个分块前，且只在该分块出现后补上', () => {
  assert.equal(needsSpaceBetween('好', 'a'), true);
  assert.equal(needsSpaceBetween('a', '好'), true);
  assert.equal(needsSpaceBetween('好', '好'), false);
  assert.equal(needsSpaceBetween('a', 'b'), false);

  assert.deepEqual(spaceChunks(['你好', 'world']), ['你好', ' world']);
  assert.deepEqual(spaceChunks(['world', '你好']), ['world', ' 你好']);
  assert.deepEqual(spaceChunks(['你好', '世界']), ['你好', '世界']);
});

test('中英混排：流式过程中空格只出现在真正相邻的分块之间', () => {
  // 原文已有空格：不再额外补空格
  const spaced = buildStreamParts('性能 ok');
  const spacedText = spaced.buckets.map(b => b.text).concat(spaced.live.map(s => s.text)).join('');
  assert.equal(spacedText, '性能 ok');

  // 原文没有空格：把半角空格补在后一个分块前面
  const tight = buildStreamParts('性能ok');
  const tightText = tight.buckets.map(b => b.text).concat(tight.live.map(s => s.text)).join('');
  assert.equal(tightText, '性能 ok');
  assert.equal(tight.live[tight.live.length - 1].text, ' ok');
});
