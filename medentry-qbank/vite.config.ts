import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { themedValue } from './src/theme-palette.js';
import { savedReviewPlugin } from './scripts/question-import/saved-review.js';

function containsFiles(directory: string): boolean {
  return existsSync(directory) && readdirSync(directory, { withFileTypes: true }).some((entry) => entry.isFile() || entry.isSymbolicLink() || (entry.isDirectory() && containsFiles(resolve(directory, entry.name))));
}

export function assertNoLegacyPrivateAssets(root = process.cwd()): void {
  const legacyPrivateAssets = resolve(root, 'public/imported-question-assets');
  if (containsFiles(legacyPrivateAssets)) {
    throw new Error('Refusing to build while private imported assets are present under public/. Move them to data/imported/assets.');
  }
}

export default defineConfig(({ command }) => {
  if (command === 'build') assertNoLegacyPrivateAssets();
  // Configure an Adobe Fonts web project for this deployment. Keep offline
  // builds self-contained and never bundle the provider's font files.
  const fontProject = process.env.ADOBE_FONTS_PROJECT_ID?.trim();
  if (fontProject && !/^[a-z0-9]{7}$/.test(fontProject)) throw Error('Invalid Adobe Fonts project ID');
  return {
    base: process.env.GITHUB_PAGES === 'true' ? '/medentry-qbank-phase-1/' : '/',
    // The Pages demo needs only the compiled application. Never copy loose
    // files from a developer's public directory into the uploaded artifact.
    build: { copyPublicDir: process.env.GITHUB_PAGES !== 'true' },
    css: { postcss: { plugins: [{
      postcssPlugin: 'practice-theme',
      Once(root) {
        root.walkDecls(decl => {
          const themed = themedValue(decl.prop, decl.value);
          if (themed !== decl.value) decl.cloneAfter({ value: themed });
        });
      },
    }] } },
    plugins: [react(), Boolean(fontProject) && process.env.VITE_OFFLINE_PREVIEW !== 'true' && {
      name: 'study-fonts',
      transformIndexHtml() {
        return [{ tag: 'link', attrs: { rel: 'stylesheet', href: 'https://use.typekit.net/' + fontProject + '.css' } }];
      },
    }, command === 'serve' && process.env.VITE_SAVED_REVIEW === 'true'
      && process.env.GITHUB_PAGES !== 'true' && savedReviewPlugin(process.env.MEDENTRY_HUMAN_REVIEW === '1' && process.env.NODE_ENV !== 'production')],
    server: {
      host: '127.0.0.1',
      fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx}', '**/.git/**', '**/data/imported/**', '**/data/*.sqlite*'] },
      watch: { ignored: ['**/data/imported/**'] },
      port: 5173,
      proxy: { '/api': 'http://127.0.0.1:4173' },
    },
    preview: { host: '127.0.0.1', port: 5173 },
  };
});
