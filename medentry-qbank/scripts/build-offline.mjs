import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = resolve(root, 'dist-offline');
const path = resolve(directory, 'UCAT-Practice.html');

// Use a fresh, in-memory production build. Never package dist, public, local
// environment files, dev-only saved review handlers or the server database.
const result = await build({
  root, configFile: false, envDir: false, publicDir: false, plugins: [react()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    'import.meta.env.VITE_STATIC_DEMO': JSON.stringify('true'),
    'import.meta.env.VITE_OFFLINE_PREVIEW': JSON.stringify('true'),
    'import.meta.env.VITE_SAVED_REVIEW': JSON.stringify('false'),
  },
  build: {
    write: false, cssCodeSplit: false, sourcemap: false, modulePreload: false,
    lib: { entry: resolve(root, 'src/main.tsx'), name: 'UCATPractice', formats: ['iife'] },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const files = [result].flat().flatMap(bundle => bundle.output);
const js = files.find(f => f.type === 'chunk' && f.isEntry);
const css = files.find(f => f.type === 'asset' && f.fileName.endsWith('.css'));
if (!js || !css || files.length !== 2 || js.imports.length || js.dynamicImports.length) {
  throw new Error('Offline preview requires exactly one script and one stylesheet.');
}
const modules = Object.keys(js.modules).map(id => id.replaceAll('\\', '/'));
if (modules.some(id => /\/(?:data|public|scripts\/question-import)\/|\/pages\/SavedReview\.|\/server\/(?:db|index|question-source)\./.test(id)) ||
    !modules.some(id => id.endsWith('/src/pages/Trainer.tsx')) ||
    !modules.some(id => id.endsWith('/src/demoApi.ts'))) {
  throw new Error('Expected only the static application and built-in exercise bank.');
}
const template = await readFile(resolve(root, 'index.html'), 'utf8');
const source = js.code.replace(/<\/script/gi, '<\\/script');
new Script(source, { filename: 'UCAT-Practice.html' });
const html = template
  .replace('</head>', () => '<style>' + String(css.source).replace(/<\/style/gi, '<\\/style') + '</style></head>')
  .replace('<script type="module" src="/src/main.tsx"></script>', () =>
    '<script>' + source + '</script>');
if (!html.includes(source) || !html.includes('<style>')) throw new Error('The entry template has changed.');
if (/<script\b[^>]*\bsrc=|<link\b[^>]*\bhref=|\/api\/bootstrap|\/api\/saved-review/i.test(html)) {
  throw new Error('The preview still depends on a server.');
}
await mkdir(directory, { recursive: true });
const temporary = path + '.' + process.pid + '.tmp';
await writeFile(temporary, html, { flag: 'wx' });
await rename(temporary, path);
console.log('Offline preview saved in dist-offline/UCAT-Practice.html');
