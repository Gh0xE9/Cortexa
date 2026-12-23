import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const BRIDGE_DIR = path.join(ROOT, 'bridge');
const RELEASE = path.join(ROOT, 'release');

const KEY_CANDIDATES = [
  process.env.CORTEXA_KEY,
  process.env.MAPUS_KEY, // 旧环境变量名，保留兼容
  path.join(ROOT, 'build', 'cortexa.pem'),
  path.join(os.homedir(), '.cortexa', 'cortexa.pem'),
  path.join(ROOT, 'build', 'mapus.pem'), // 旧发布私钥位置，保留兼容
  path.join(os.homedir(), '.mapus', 'mapus.pem')
].filter(Boolean);
const KEY = KEY_CANDIDATES.find(candidate => fs.existsSync(candidate));

const manifestPath = path.join(DIST, 'manifest.json');
if (!fs.existsSync(manifestPath)) {
  console.error('dist 不存在，先执行 npm run build');
  process.exit(1);
}

const version = JSON.parse(fs.readFileSync(manifestPath, 'utf8')).version;

function publicKeyDer(pemPath) {
  const key = crypto.createPrivateKey(fs.readFileSync(pemPath));
  return crypto.createPublicKey(key).export({ type: 'spki', format: 'der' });
}

function extensionId(der) {
  const hash = crypto.createHash('sha256').update(der).digest('hex').slice(0, 32);
  return hash.split('').map(c => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

const hasKey = Boolean(KEY);
const der = hasKey ? publicKeyDer(KEY) : null;

const JUNK = new Set(['.DS_Store', 'Thumbs.db', '.git', 'node_modules', '.github']);
const SKIP_EXT = ['.map', '.pem', '.crx'];

function walk(dir, skipDirs = new Set(), out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (JUNK.has(item.name) || skipDirs.has(item.name)) continue;
    const full = path.join(dir, item.name);
    if (item.isDirectory()) walk(full, skipDirs, out);
    else if (!SKIP_EXT.some(ext => item.name.endsWith(ext))) out.push(full);
  }
  return out;
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

const DOS_TIME = 0;
const DOS_DATE = 0x0021;
const LOCAL_ATTR = (0o100644 << 16) >>> 0;
const UNIX_MADE_BY = (3 << 8) | 20;

function writeZip(files, prefix, outFile) {
  const sorted = files.slice().sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const file of sorted) {
    const name = Buffer.from(prefix + file.name, 'utf8');
    const crc = crc32(file.data);
    const method = file.data.length ? 8 : 0;
    const body = method === 8 ? zlib.deflateRawSync(file.data, { level: 9 }) : file.data;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, name, body);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(UNIX_MADE_BY, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(method, 10);
    entry.writeUInt16LE(DOS_TIME, 12);
    entry.writeUInt16LE(DOS_DATE, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(file.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt16LE(0, 30);
    entry.writeUInt16LE(0, 32);
    entry.writeUInt16LE(0, 34);
    entry.writeUInt16LE(0, 36);
    entry.writeUInt32LE(LOCAL_ATTR, 38);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, name);

    offset += local.length + name.length + body.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(sorted.length, 8);
  end.writeUInt16LE(sorted.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  const zip = Buffer.concat([...chunks, centralBuf, end]);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, zip);

  const sha = crypto.createHash('sha256').update(zip).digest('hex');
  const rawSize = sorted.reduce((sum, f) => sum + f.data.length, 0);
  return { zip, sha, count: sorted.length, rawSize };
}

function collectDir(dir, skipDirs = new Set(), transform = null) {
  const files = [];
  for (const full of walk(dir, skipDirs)) {
    const rel = path.relative(dir, full).split(path.sep).join('/');
    const data = transform ? transform(rel, full) : fs.readFileSync(full);
    files.push({ name: rel, data });
  }
  return files;
}

// 1. Package Chrome Extension (lowercase)
const extFiles = collectDir(DIST, new Set(), (rel, full) => {
  if (rel === 'manifest.json' && der) {
    const manifest = JSON.parse(fs.readFileSync(full, 'utf8'));
    manifest.key = der.toString('base64');
    return Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }
  return fs.readFileSync(full);
});
const extZipPath = path.join(RELEASE, `cortexa-${version}.zip`);
// Chrome Web Store 要求 manifest.json 位于压缩包根目录，这里不能加子目录前缀
const extRes = writeZip(extFiles, '', extZipPath);

// 2. Package Unified Bridge (cortexa-bridge, lowercase)
const universalDir = path.join(BRIDGE_DIR, 'cortexa-bridge');
const universalZipPath = path.join(RELEASE, `cortexa-bridge-${version}.zip`);
const universalRes = fs.existsSync(universalDir)
  ? writeZip(collectDir(universalDir), 'cortexa-bridge/', universalZipPath)
  : null;

const printEntry = (label, outPath, res) => {
  if (!res) return;
  const ratio = res.rawSize ? ((1 - res.zip.length / res.rawSize) * 100).toFixed(1) : '0.0';
  console.log(`${label.padEnd(10)} ${path.relative(ROOT, outPath)}  ${(res.zip.length / 1024).toFixed(1)} KB  (${res.count} files, -${ratio}%)`);
  console.log(`SHA-256    ${res.sha}`);
};

console.log('');
console.log(`cortexa v${version} release packages`);
printEntry('EXT', extZipPath, extRes);
printEntry('BRIDGE', universalZipPath, universalRes);
if (hasKey) {
  console.log(`EXT ID     ${extensionId(der)} (manifest.key injected)`);
} else {
  console.log('EXT ID     未固定 —— 本次打包没有注入 manifest.key');
  console.log('           换目录「加载已解压的扩展程序」时扩展 ID 会变，本地数据将留在旧 ID 下。');
  console.log('           发布前请把发布私钥放到 build/cortexa.pem 或 ~/.cortexa/cortexa.pem。');
}
console.log('');
