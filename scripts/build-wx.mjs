import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-wx');
const templateDir = path.join(rootDir, 'wx-template');

const WX_MAIN_PACKAGE_LIMIT_BYTES = 4 * 1024 * 1024;

function ensureCleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function copyTemplateFiles() {
  for (const name of fs.readdirSync(templateDir)) {
    fs.copyFileSync(path.join(templateDir, name), path.join(outDir, name));
  }
}

function measureDirSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += measureDirSize(fullPath);
    } else {
      total += fs.statSync(fullPath).size;
    }
  }
  return total;
}

async function run() {
  ensureCleanDir(outDir);
  copyTemplateFiles();

  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src', 'entry-wx.ts')],
    outfile: path.join(outDir, 'game.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2018',
    minify: true,
    charset: 'utf8',
    define: {
      'process.env.NODE_ENV': '"production"',
    },
  });

  const totalBytes = measureDirSize(outDir);
  const gameJsBytes = fs.statSync(path.join(outDir, 'game.js')).size;
  const totalKB = (totalBytes / 1024).toFixed(2);
  const gameJsKB = (gameJsBytes / 1024).toFixed(2);
  const pct = ((totalBytes / WX_MAIN_PACKAGE_LIMIT_BYTES) * 100).toFixed(2);

  console.log(`[build:wx] 微信小游戏产物已生成至: ${outDir}`);
  console.log(`[build:wx] game.js: ${gameJsKB} KB | 总主包体积: ${totalKB} KB (${pct}% of 4MB 限制)`);

  if (totalBytes > WX_MAIN_PACKAGE_LIMIT_BYTES) {
    console.error('[build:wx] 错误：主包体积超出微信小游戏 4MB 限制！');
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('[build:wx] 构建失败:', err);
  process.exit(1);
});
