import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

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
  return {
    base: process.env.GITHUB_PAGES === 'true' ? '/medentry-qbank-phase-1/' : '/',
    plugins: [react()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      proxy: { '/api': 'http://127.0.0.1:4173' },
    },
    preview: { host: '127.0.0.1', port: 5173 },
  };
});
