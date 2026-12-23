import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.GITHUB_PAGES === 'true' ? '/medentry-qbank-phase-1/' : '/',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    allowedHosts: ['.serveousercontent.com'],
    proxy: { '/api': 'http://127.0.0.1:4173' },
  },
  preview: { host: '127.0.0.1', port: 5173 },
});
