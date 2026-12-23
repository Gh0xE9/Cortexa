#!/usr/bin/env node
/**
 * 扩展身份工具：管理 manifest.key，让未打包加载时的扩展 ID 保持稳定。
 *
 * 背景：Chrome 对「加载已解压的扩展程序」用目录绝对路径的哈希推导扩展 ID，
 * 目录一变 ID 就变，chrome.storage.local 随之换成一个全新的命名空间，
 * 旧配置与历史会话会「消失」（其实还在旧 ID 下）。
 * 写入固定的 manifest.key 后，ID 由公钥决定，跨目录、跨机器都不变。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 发布用私钥：命中即代表「这就是线上那个扩展」，优先级最高 */
const RELEASE_PEMS = [
  path.join(ROOT, 'build', 'cortexa.pem'),
  path.join(os.homedir(), '.cortexa', 'cortexa.pem'),
  path.join(ROOT, 'build', 'mapus.pem'),
  path.join(os.homedir(), '.mapus', 'mapus.pem')
];

/** 开发用私钥：保证本地未打包加载的 ID 稳定（放在仓库外，避免进版本库） */
const DEV_PEM = path.join(os.homedir(), '.cortexa', 'cortexa-dev.pem');

export function findReleasePem() {
  for (const pem of RELEASE_PEMS) {
    if (fs.existsSync(pem)) return pem;
  }
  return '';
}

export function publicKeyDer(pemPath) {
  const key = crypto.createPrivateKey(fs.readFileSync(pemPath));
  return crypto.createPublicKey(key).export({ type: 'spki', format: 'der' });
}

export function extensionId(der) {
  const hash = crypto.createHash('sha256').update(der).digest('hex').slice(0, 32);
  return hash.split('').map(c => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

export function ensureDevPem() {
  if (fs.existsSync(DEV_PEM)) return DEV_PEM;
  fs.mkdirSync(path.dirname(DEV_PEM), { recursive: true });
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  fs.writeFileSync(DEV_PEM, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  return DEV_PEM;
}

export function readManifest(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function idFromKey(base64) {
  if (!base64) return '';
  return extensionId(Buffer.from(base64, 'base64'));
}

const isMain = Boolean(process.argv[1])
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const args = process.argv.slice(2);
const manifestFile = path.join(ROOT, 'extension', 'manifest.json');

if (!isMain) {
  // 作为模块被 build.mjs 引用时，只导出函数，不执行命令行逻辑
} else if (args.includes('--dev')) {
  const release = findReleasePem();
  const pem = release || ensureDevPem();
  const der = publicKeyDer(pem);
  const key = der.toString('base64');
  const manifest = readManifest(manifestFile);
  if (manifest.key === key) {
    console.log('manifest.key 已是该固定公钥，无需改动');
  } else {
    manifest.key = key;
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
    console.log('已写入 extension/manifest.json 的 manifest.key');
  }
  console.log('来源    ' + pem + (release ? '（发布私钥）' : '（开发私钥，自动生成）'));
  console.log('EXT ID  ' + extensionId(der));
  console.log('');
  console.log('下一步：npm run build 后重新加载扩展，dist/ 与 extension/ 会共享同一个 ID。');
  console.log('注意：ID 会变化，旧 ID 下的历史会话需要先用「导出备份」保存再导入。');
} else {
  const manifest = readManifest(manifestFile);
  const key = manifest.key || '';
  if (!key) {
    console.log('未固定 key —— 扩展 ID 随「加载已解压的扩展程序」的目录路径变化');
    console.log('运行 npm run key:dev 可写入固定公钥');
  } else {
    console.log('EXT ID  ' + idFromKey(key));
    console.log('来源    manifest.key（固定）');
  }
}
