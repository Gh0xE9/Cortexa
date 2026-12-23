import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { appVersion } from '../src/sidepanel/i18n.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function readJson(...parts) {
  return JSON.parse(readFileSync(join(ROOT, ...parts), 'utf8'));
}

test('插件本体与通用桥接的 version 字段始终一致', () => {
  const manifest = readJson('extension', 'manifest.json');
  const rootPkg = readJson('package.json');
  const bridgePkg = readJson('bridge', 'cortexa-bridge', 'package.json');

  const versions = {
    'extension/manifest.json': manifest.version,
    'package.json': rootPkg.version,
    'bridge/cortexa-bridge/package.json': bridgePkg.version,
    'src/sidepanel/i18n.js appVersion()': appVersion(),
  };

  const distinct = new Set(Object.values(versions));
  assert.equal(
    distinct.size,
    1,
    `版本号已经漂了：${JSON.stringify(versions, null, 2)}。改版本时这两个文件要一起改。`,
  );

  const version = Object.values(versions)[0];
  assert.match(version, /^\d+\.\d+\.\d+$/, `版本号格式不对：${version}`);
});
