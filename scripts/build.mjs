import fs from 'node:fs';
import { extensionId } from './identity.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MODULE_DIRS = [
  process.env.CORTEXA_NODE_MODULES,
  process.env.MAPUS_NODE_MODULES, // 旧环境变量名，保留兼容
  path.join(process.cwd(), 'node_modules'),
].filter(Boolean);

function load(name) {
  for (const dir of MODULE_DIRS) {
    try {
      return require(path.join(dir, name));
    } catch (err) {
      if (err.code !== 'MODULE_NOT_FOUND') throw err;
    }
  }
  return require(name);
}

const esbuild = load('esbuild');
const JavaScriptObfuscator = load('javascript-obfuscator');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const DIST = path.join(ROOT, 'dist');

const args = new Map(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const LEVEL = args.get('level') || 'mid';
const OUT = args.get('out') || DIST;

if (!['min', 'mid', 'max'].includes(LEVEL)) {
  console.error(`未知 level: ${LEVEL}（可选 min / mid / max）`);
  process.exit(1);
}

const BG_ORDER = [
  'background/common.js',
  'background/browser.js',
  'background/agent.js',
  'background/dsh-bridge.js'
];

const obfuscatorOptions = (seed, opts = {}) => {
  const strings = opts.strings !== false;
  const heavy = LEVEL === 'max';
  return {
    compact: true,
    target: 'browser',
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false,
    renameProperties: false,
    selfDefending: heavy && opts.selfDefending !== false,
    debugProtection: false,
    debugProtectionInterval: 0,
    disableConsoleOutput: false,
    stringArray: LEVEL !== 'min' && strings,
    stringArrayThreshold: heavy ? 0.92 : 0.6,
    stringArrayEncoding: LEVEL === 'min' ? [] : (heavy ? ['base64', 'rc4'] : ['base64']),
    stringArrayIndexShift: true,
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayWrappersType: 'function',
    stringArrayWrappersCount: 2,
    stringArrayWrappersChainedCalls: true,
    splitStrings: heavy && strings && opts.splitStrings !== false,
    splitStringsChunkLength: 8,
    controlFlowFlattening: heavy && opts.controlFlow !== false,
    controlFlowFlatteningThreshold: 0.5,
    deadCodeInjection: heavy && opts.deadCode !== false,
    deadCodeInjectionThreshold: 0.25,
    numbersToExpressions: LEVEL !== 'min',
    simplify: true,
    seed
  };
};

const seedOf = name => {
  const hex = crypto.createHash('sha1').update(name).digest('hex').slice(0, 6);
  return parseInt(hex, 16) % 100000;
};

const stats = { files: 0, raw: 0, out: 0 };

async function compile(name, source, outFile, opts = {}) {
  const res = await esbuild.transform(source, {
    minify: true,
    target: 'chrome120',
    legalComments: 'none',
    charset: 'utf8',
    loader: 'js'
  });
  let code = res.code;
  if (LEVEL !== 'min' && opts.obfuscate !== false) {
    code = JavaScriptObfuscator.obfuscate(code, obfuscatorOptions(seedOf(name), opts)).getObfuscatedCode();
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, code);
  stats.files += 1;
  stats.raw += Buffer.byteLength(source);
  stats.out += Buffer.byteLength(code);
  return code;
}

function concatSources(files) {
  return files.map(f => fs.readFileSync(path.join(EXT, f), 'utf8')).join('\n');
}

function copyDir(from, to, filter = () => true) {
  if (!fs.existsSync(from)) return;
  for (const item of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, item.name);
    const dest = path.join(to, item.name);
    if (item.isDirectory()) copyDir(src, dest, filter);
    else if (filter(item.name)) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
    }
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const bgSource = fs.readFileSync(path.join(EXT, 'background/service-worker.js'), 'utf8');
const rest = bgSource.replace(/importScripts\([\s\S]*?\);/, '').trim();

const pagefnSource = fs.readFileSync(path.join(EXT, 'background/page-helpers.js'), 'utf8');
await compile('page-helpers', pagefnSource, path.join(OUT, 'background/page-helpers.js'), { obfuscate: false });

const bgSourceConcat = concatSources(BG_ORDER) + '\n' + rest;
const bgCode = await compile('background', bgSourceConcat, path.join(OUT, 'background/service-worker.js'));
fs.writeFileSync(path.join(OUT, 'background/service-worker.js'), `importScripts('/background/page-helpers.js');\n${bgCode}`);

copyDir(path.join(EXT, 'sidepanel'), path.join(OUT, 'sidepanel'));
copyDir(path.join(EXT, '_locales'), path.join(OUT, '_locales'));
copyDir(path.join(EXT, 'icons'), path.join(OUT, 'icons'), n => /^(icon(16|32|48|64|128|256)|logo)\.png$/.test(n));

const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

const outFiles = [];
(function walk(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, item.name);
    if (item.isDirectory()) walk(p);
    else outFiles.push(p);
  }
})(OUT);

let total = 0;
for (const f of outFiles) total += fs.statSync(f).size;

const kb = n => (n / 1024).toFixed(1) + ' KB';
console.log(`Cortexa 构建完成  level=${LEVEL}  version=${manifest.version}`);
console.log(`资源文件 ${outFiles.length} 个，合计 ${kb(total)}`);
console.log(`JS 源 ${kb(stats.raw)} → 产物 ${kb(stats.out)}`);
if (manifest.key) {
  console.log(`EXT ID  ${extensionId(Buffer.from(manifest.key, 'base64'))}（manifest.key 固定，跨目录跨机器一致）`);
} else {
  console.log('EXT ID  未固定 —— 扩展 ID 随加载目录路径变化，运行 npm run key:dev 可固定');
}
