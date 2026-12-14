import test from 'node:test';
import assert from 'node:assert/strict';
import { highlightCode } from '../src/sidepanel/highlight.js';
import { parseBlocks } from '../src/sidepanel/markdown.js';
import { segmentStreamText, buildStreamParts } from '../src/sidepanel/stream.js';

test('highlightCode 识别关键字、字符串、注释、数字和函数名', () => {
  const src = `// demo\nconst count = 42;\nrunTask("ok");`;
  const tokens = highlightCode(src, 'js');
  const byType = type => tokens.filter(t => t.type === type).map(t => t.text);
  assert.deepEqual(byType('comment'), ['// demo']);
  assert.deepEqual(byType('keyword'), ['const']);
  assert.deepEqual(byType('number'), ['42']);
  assert.deepEqual(byType('fn'), ['runTask']);
  assert.deepEqual(byType('string'), ['"ok"']);
  assert.equal(tokens.map(t => t.text).join(''), src);
});

test('highlightCode 在 bash 中不把 https:// 误判为注释且保留 # 注释', () => {
  const sh = `# clone repo\ngit clone https://github.com/icecliffs/cortexa.git`;
  const tokens = highlightCode(sh, 'bash');
  const comments = tokens.filter(t => t.type === 'comment').map(t => t.text);
  assert.deepEqual(comments, ['# clone repo']);
  assert.equal(tokens.map(t => t.text).join(''), sh);
});

test('parseBlocks 保留代码块语言标识', () => {
  const blocks = parseBlocks('```bash\nnpm run bridge\n```');
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'code');
  assert.equal(blocks[0].lang, 'bash');
  assert.equal(blocks[0].text, 'npm run bridge');
});

test('highlightCode 在非脚本语言中不把 CSS 颜色 #fff 当作注释', () => {
  const css = `.box { color: #fff; }`;
  const tokens = highlightCode(css, 'css');
  assert.equal(tokens.some(t => t.type === 'comment'), false);
  assert.equal(tokens.map(t => t.text).join(''), css);
});

test('buildStreamParts 保持增量追加时已有分块 key 稳定且无内容丢失', () => {
  const s1 = '正在分析当前网页结构并提取关键表格数据';
  const s2 = s1 + '，随后生成完整汇总。';
  const p1 = buildStreamParts(s1);
  const p2 = buildStreamParts(s2);
  assert.equal(p1.buckets.length, 0);
  assert.equal(p1.live.map(x => x.text).join(''), s1);
  assert.equal(p2.live.map(x => x.text).join(''), s2);
  // Prefix chunks keep exact same keys so they never re-animate
  for (let i = 0; i < p1.live.length - 1; i++) {
    assert.equal(p2.live[i].key, p1.live[i].key);
    assert.equal(p2.live[i].text, p1.live[i].text);
  }
});

test('buildStreamParts 对超长文本按桶折叠旧片段以控制 DOM 数量', () => {
  const longText = Array.from({ length: 120 }, (_, i) => `word${i}`).join(' ');
  const parts = buildStreamParts(longText);
  assert.ok(parts.buckets.length >= 2);
  assert.ok(parts.live.length <= 80);
  const reconstructed =
    parts.buckets.map(b => b.text).join('') +
    parts.live.map(c => c.text).join('');
  assert.equal(reconstructed, longText);
});
