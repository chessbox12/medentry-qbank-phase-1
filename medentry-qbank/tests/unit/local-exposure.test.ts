import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertNoLegacyPrivateAssets } from '../../vite.config.js';

const root = process.cwd();

describe('local-only development boundary', () => {
  it('keeps Vite development and preview on loopback without external host exceptions', () => {
    const config = readFileSync(resolve(root, 'vite.config.ts'), 'utf8');

    expect(config.match(/host:\s*'127\.0\.0\.1'/g)).toHaveLength(2);
    expect(config).not.toMatch(/allowedHosts|serveousercontent|0\.0\.0\.0|host:\s*true/);
    expect(config).toContain("proxy: { '/api': 'http://127.0.0.1:4173' }");
  });

  it('allows proprietary imports only in ignored data storage and retains the public build guard', () => {
    const role = readFileSync(resolve(root, 'orchestration/roles/question_data.md'), 'utf8');

    expect(role).toContain('only under ignored `data/imported/`');
    expect(role).toContain('every destination under `public/`, `dist/`');
    expect(role).not.toContain('`public/imported-question-assets/`');

    const temporaryRoot = mkdtempSync(resolve(tmpdir(), 'medentry-public-guard-'));
    try {
      assertNoLegacyPrivateAssets(temporaryRoot);
      const legacyDirectory = resolve(temporaryRoot, 'public/imported-question-assets');
      mkdirSync(legacyDirectory, { recursive: true });
      writeFileSync(resolve(legacyDirectory, 'private.bin'), 'synthetic test bytes');
      expect(() => assertNoLegacyPrivateAssets(temporaryRoot)).toThrow(/Refusing to build while private imported assets are present under public/);
    } finally {
      rmSync(temporaryRoot, { recursive: true, force: true });
    }
  });
});
