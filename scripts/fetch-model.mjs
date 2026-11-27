#!/usr/bin/env node
/**
 * 准备模型：从上游仓库下载「刚的门」，并改造成本项目需要的形态。
 *
 *   node scripts/fetch-model.mjs           # 下载缺失的文件 + 重新生成 pet 配置
 *   node scripts/fetch-model.mjs --force   # 全部重下
 *   node scripts/fetch-model.mjs --check   # 只检查，不下载
 *
 * 项目本身不附带任何第三方模型文件，跑这个脚本才会落到 assets/刚的门/。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODEL_DIR = path.join(ROOT, 'assets', '刚的门');

const UPSTREAM = {
  repo: 'Xnmk029/L2D_library',
  branch: 'main',
  dir: '刚的门',
};

const RAW = `https://raw.githubusercontent.com/${UPSTREAM.repo}/${UPSTREAM.branch}/`;
const LFS = `https://media.githubusercontent.com/media/${UPSTREAM.repo}/${UPSTREAM.branch}/`;

// source: raw 走普通下载，lfs 走 LFS 媒体地址（raw 只会拿到 131 字节的指针文件）
const FILES = [
  { name: '刚的门.model3.json', source: 'raw' },
  { name: '刚的门.moc3', source: 'lfs', minSize: 100000 },
  { name: '刚的门.physics3.json', source: 'raw' },
  { name: '刚的门.cdi3.json', source: 'raw' },
  { name: '刚的门.vtube.json', source: 'raw', optional: true },
  { name: '吐舌.exp3.json', source: 'raw' },
  { name: '无语，典型的闹钟思维.exp3.json', source: 'raw' },
  { name: '2fd4a369-0399-426f-8717-7db95f384d49.png', source: 'raw', saveAs: 'thumbnail.png' },
  { name: '刚的门.2048/texture_00.png', source: 'raw' },
];

const EXPRESSIONS = [
  { Name: '吐舌', File: '吐舌.exp3.json' },
  { Name: '无语', File: '无语，典型的闹钟思维.exp3.json' },
];

const EYE_BLINK_IDS = ['ParamEyeLOpen', 'ParamEyeROpen'];
const LIP_SYNC_IDS = ['ParamMouthOpenY'];

// Cubism Core 也是第三方二进制（Live2D 专有许可），不随仓库分发，从这里取官方文件
const CUBISM_CORE = {
  url: 'https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js',
  dest: path.join(ROOT, 'vendor', 'live2dcubismcore.min.js'),
  minSize: 150000,
};

const args = new Set(process.argv.slice(2));
const FORCE = args.has('--force');
const CHECK_ONLY = args.has('--check');

const sizeOf = (p) => {
  try { return fs.statSync(p).size; } catch { return -1; }
};

function urlFor(file) {
  const base = file.source === 'lfs' ? LFS : RAW;
  const rel = UPSTREAM.dir + '/' + file.name;
  return base + rel.split('/').map(encodeURIComponent).join('/');
}

const LFS_POINTER_HEAD = 'version https://git-lfs.github.com/spec';

async function download(file) {
  const target = path.join(MODEL_DIR, file.saveAs || file.name);
  const existing = sizeOf(target);
  const min = file.minSize || 64;

  if (!FORCE && existing >= min) {
    return { file: file.name, status: 'skip', bytes: existing };
  }

  const res = await fetch(urlFor(file));
  if (!res.ok) throw new Error('HTTP ' + res.status + ' — ' + urlFor(file));
  const buf = Buffer.from(await res.arrayBuffer());

  if (buf.subarray(0, LFS_POINTER_HEAD.length).toString('utf8') === LFS_POINTER_HEAD) {
    throw new Error('拿到的是 Git LFS 指针文件（' + buf.length + ' 字节），这个文件得走 media 地址');
  }
  if (buf.length < min) {
    throw new Error('只有 ' + buf.length + ' 字节，比预期小（至少 ' + min + '）');
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buf);
  return { file: file.name, status: existing > 0 ? 'refresh' : 'new', bytes: buf.length };
}

/**
 * 把上游的 model3.json 改造成本项目要的版本：
 * - 注册两个表情（吐舌 / 无语），右键菜单和点击反应要用
 * - 补 EyeBlink / LipSync 参数组，框架才能自动眨眼
 * 上游原文件不动，另存为 刚的门.pet.model3.json。
 */
function buildPetSettings() {
  const srcPath = path.join(MODEL_DIR, '刚的门.model3.json');
  const src = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
  const refs = src.FileReferences || {};

  const pet = {
    Version: 3,
    FileReferences: {
      Moc: refs.Moc || '刚的门.moc3',
      Textures: refs.Textures || ['刚的门.2048/texture_00.png'],
      ...(refs.Physics ? { Physics: refs.Physics } : {}),
      ...(refs.DisplayInfo ? { DisplayInfo: refs.DisplayInfo } : {}),
      Expressions: EXPRESSIONS,
    },
    Groups: [
      { Target: 'Parameter', Name: 'EyeBlink', Ids: EYE_BLINK_IDS },
      { Target: 'Parameter', Name: 'LipSync', Ids: LIP_SYNC_IDS },
    ],
  };

  const outPath = path.join(MODEL_DIR, '刚的门.pet.model3.json');
  fs.writeFileSync(outPath, JSON.stringify(pet, null, 2) + '\n');
  return outPath;
}

async function fetchCubismCore() {
  const existing = sizeOf(CUBISM_CORE.dest);
  if (!FORCE && existing >= CUBISM_CORE.minSize) {
    console.log(String(existing).padStart(9), 'skip   ', 'vendor/live2dcubismcore.min.js');
    return;
  }
  const res = await fetch(CUBISM_CORE.url);
  if (!res.ok) throw new Error('Cubism Core 下载失败：HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < CUBISM_CORE.minSize) throw new Error('Cubism Core 文件异常（' + buf.length + ' 字节）');
  fs.mkdirSync(path.dirname(CUBISM_CORE.dest), { recursive: true });
  fs.writeFileSync(CUBISM_CORE.dest, buf);
  console.log(String(buf.length).padStart(9), 'new    ', 'vendor/live2dcubismcore.min.js');
}

function verify() {
  const checks = [
    [path.join(MODEL_DIR, '刚的门.pet.model3.json'), 64, 'assets/刚的门/刚的门.pet.model3.json'],
    [path.join(MODEL_DIR, '刚的门.moc3'), 100000, 'assets/刚的门/刚的门.moc3'],
    [path.join(MODEL_DIR, '刚的门.2048', 'texture_00.png'), 10000, 'assets/刚的门/刚的门.2048/texture_00.png'],
    [CUBISM_CORE.dest, CUBISM_CORE.minSize, 'vendor/live2dcubismcore.min.js'],
  ];
  return checks
    .map(([abs, min, label]) => (sizeOf(abs) < min ? label + ' 缺失或过小（' + sizeOf(abs) + ' 字节）' : null))
    .filter(Boolean);
}


async function main() {
  console.log('上游：https://github.com/' + UPSTREAM.repo + '（' + UPSTREAM.dir + '）');
  console.log('目标：' + MODEL_DIR + '\n');

  if (CHECK_ONLY) {
    const problems = verify();
    if (problems.length) { console.error('未就绪：\n  ' + problems.join('\n  ')); process.exit(1); }
    console.log('模型已就绪。');
    return;
  }

  fs.mkdirSync(MODEL_DIR, { recursive: true });

  let failed = 0;
  for (const file of FILES) {
    try {
      const r = await download(file);
      console.log(String(r.bytes).padStart(9), r.status.padEnd(7), r.file);
    } catch (e) {
      failed++;
      if (file.optional) { console.warn('  可选文件跳过：' + file.name + '（' + e.message + '）'); continue; }
      console.error('  下载失败：' + file.name + ' — ' + e.message);
    }
  }

  if (failed) {
    console.error('\n有 ' + failed + ' 个必需文件失败，先解决网络再重跑。');
    process.exit(1);
  }

  const petPath = buildPetSettings();
  console.log('\n已生成 ' + path.relative(ROOT, petPath) + '（表情 ' + EXPRESSIONS.length + ' 个 + 眨眼组）');

  await fetchCubismCore();

  const problems = verify();
  if (problems.length) {
    console.error('\n自检没过：\n  ' + problems.join('\n  '));
    process.exit(1);
  }
  console.log('全部就绪，双击「启动桌宠.cmd」即可。');
}

main().catch((e) => { console.error(e); process.exit(1); });
