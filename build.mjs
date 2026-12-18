import { cpSync, mkdirSync, rmSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild-wasm';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

const root = process.cwd();
const dist = path.join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(path.join(dist, 'assets'), { recursive: true });

await esbuild.build({
  absWorkingDir: root,
  entryPoints: [path.join(root, 'src/main.tsx')],
  outfile: path.join(dist, 'assets/app.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  sourcemap: false,
  minify: true,
  loader: {
    '.png': 'file',
    '.jpg': 'file',
    '.jpeg': 'file',
    '.svg': 'file',
    '.gif': 'file',
    '.woff': 'file',
    '.woff2': 'file',
  },
});

const css = await postcss([tailwindcss(), autoprefixer]).process(
  readFileSync(path.join(root, 'src/index.css'), 'utf8'),
  { from: path.join(root, 'src/index.css'), to: path.join(dist, 'assets/app.css') },
);
writeFileSync(path.join(dist, 'assets/app.css'), css.css);

copyFileSync(path.join(root, 'index.html'), path.join(dist, 'index.html'));

const srcAssets = path.join(root, 'src/assets');
if (existsSync(srcAssets)) {
  cpSync(srcAssets, path.join(dist, 'src/assets'), { recursive: true, force: true });
}

console.log('[GTM Intelligence AI] Production bundle created.');
