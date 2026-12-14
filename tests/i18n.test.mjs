import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MESSAGES, resolveLocale, t, buildBridgePrompt, BRIDGE_URLS } from '../src/sidepanel/i18n.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('i18n 中英文词典 key 完全对齐且无空值', () => {
  const zhKeys = Object.keys(MESSAGES.zh).sort();
  const enKeys = Object.keys(MESSAGES.en).sort();
  assert.deepEqual(zhKeys, enKeys);
  for (const key of zhKeys) {
    assert.ok(typeof MESSAGES.zh[key] === 'string' && MESSAGES.zh[key].length > 0, `zh missing ${key}`);
    assert.ok(typeof MESSAGES.en[key] === 'string' && MESSAGES.en[key].length > 0, `en missing ${key}`);
  }
});

test('i18n 翻译与参数插值在中英文下正常工作', () => {
  assert.equal(resolveLocale('zh'), 'zh');
  assert.equal(resolveLocale('en'), 'en');
  assert.equal(t('zh', 'composer.queueTitle', { count: 3 }), '队列中 · 3 条待发送');
  assert.equal(t('en', 'composer.queueTitle', { count: 3 }), 'Queued · 3 pending');
  assert.equal(t('en', 'settings.strategy.steps', { count: 40 }), '40 steps');
});

test('buildBridgePrompt 为统一桥接生成带下载链接和输出要求的 Prompt', () => {
  for (const lang of ['zh', 'en']) {
    const prompt = buildBridgePrompt(lang);
    assert.ok(prompt.includes(BRIDGE_URLS.releases));
    assert.ok(prompt.includes('cortexa-bridge'));
    assert.ok(prompt.includes('Token'));
  }
});

test('Chrome _locales 与 manifest.json 国际化配置完整', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'extension', 'manifest.json'), 'utf8'));
  const en = JSON.parse(readFileSync(join(ROOT, 'extension', '_locales', 'en', 'messages.json'), 'utf8'));
  const zh = JSON.parse(readFileSync(join(ROOT, 'extension', '_locales', 'zh_CN', 'messages.json'), 'utf8'));
  assert.equal(manifest.default_locale, 'en');
  assert.equal(manifest.name, '__MSG_extName__');
  assert.equal(manifest.description, '__MSG_extDescription__');
  assert.equal(manifest.action.default_title, '__MSG_actionTitle__');
  for (const key of ['extName', 'extDescription', 'actionTitle']) {
    assert.ok(en[key] && en[key].message);
    assert.ok(zh[key] && zh[key].message);
  }
});
