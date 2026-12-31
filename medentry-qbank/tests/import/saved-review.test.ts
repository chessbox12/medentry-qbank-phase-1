import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import type { ImportSection, SourceRecord } from '../../scripts/question-import/contract.js';
import { auditSource, candidateManifest } from '../../scripts/question-import/validate.js';
import { savedReviewPlugin, savedReviewReader } from '../../scripts/question-import/saved-review.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const sha = (data: string) => createHash('sha256').update(data).digest('hex');
const sample = (section: ImportSection, id = 'synthetic'): SourceRecord => ({
  section, id, format: 'single_choice', prompt_or_combined_text: 'Synthetic prompt',
  choices: { A: 'Alpha', B: 'Beta' }, correct_answer: 'B', explanation: 'Synthetic explanation',
  explanation_source: 'review', explanation_read: { status: 'captured' }, check: [],
});

function fixture(section: ImportSection, source: unknown) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'saved-review-')));
  roots.push(root);
  const dir = join(root, 'data/imported/continuous', section.toLowerCase());
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'test.png'), 'synthetic asset');
  const audit = auditSource(source, section, dir);
  const manifest = candidateManifest(audit, section);
  const bank = JSON.stringify(source);
  const candidates = JSON.stringify(manifest);
  writeFileSync(join(dir, 'bank.json'), bank);
  writeFileSync(join(dir, 'candidates.json'), candidates);
  writeFileSync(join(dir, 'integration.json'), JSON.stringify({
    bankSHA256: sha(bank), manifestSHA256: sha(candidates), records: audit.length,
    eligible: Object.keys(manifest.entries).length,
  }));
  writeFileSync(join(dir, 'status.json'), JSON.stringify({ records: audit.length, bank_sha256: sha(bank) }));
  return { root, dir, read: savedReviewReader(root) };
}

describe('private saved question review', () => {
  it('rejects other client addresses, malformed origins and mismatched ports before reading a saved item', async () => {
    const { root } = fixture('QR', [
      { ...sample('QR'), prompt_or_combined_text: 'Test <em onclick="bad()">prompt</em>' }, sample('QR', 'second'),
    ]);
    type Endpoint = (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>;
    let handler: Endpoint | undefined;
    const configure = savedReviewPlugin().configureServer;
    if (typeof configure !== 'function') throw Error('Missing saved review handler');
    const register = (path: string, next: Endpoint) => {
      expect(path).toBe('/__saved-review');
      handler = next;
    };
    await configure.call({} as never, { config: { root }, middlewares: { use: register } } as unknown as import('vite').ViteDevServer);
    // Drive the registered middleware in memory so we can vary the socket
    // peer and destination independently of Host. The HTTP test below
    // additionally checks Vite's real listener and browser request headers.
    const headers = { host: '127.0.0.1:4173', 'sec-fetch-site': 'same-origin', 'x-saved-review': '1' };
    function send(extra: Record<string, string> = {}, remoteAddress = '127.0.0.1', method = 'GET') {
      const req = { method, url: '/QR/all/1', headers: { ...headers, ...extra },
        socket: { remoteAddress, localPort: 4173 } };
      return new Promise<{ status: number; cache?: string; body?: string }>((resolve, reject) => {
        const out = new Map<string, string>();
        const res = {
          statusCode: 200,
          setHeader(name: string, value: string) { out.set(name.toLowerCase(), value); },
          end(body?: string) { resolve({ status: res.statusCode, cache: out.get('cache-control'), body }); },
        };
        if (!handler) throw Error('Missing route');
        handler(req as unknown as import('node:http').IncomingMessage,
          res as unknown as import('node:http').ServerResponse).catch(reject);
      });
    }
    for (const response of await Promise.all([
        send({ host: '127.0.0.1:5173' }), send({}, '192.0.2.1'), send({ origin: 'https://example.org' }),
        send({ 'sec-fetch-site': 'cross-site' }), send({ 'x-saved-review': '' }), send({}, '127.0.0.1', 'POST'),
    ])) {
      expect(response).toEqual({ status: 404, cache: 'no-store', body: undefined });
    }
    const response = await send();
    expect(response).toMatchObject({ status: 200, cache: 'no-store' });
    const data = JSON.parse(response.body!);
    expect(data).toMatchObject({ total: 2, position: 1, row: { answer: 'B' } });
    expect(data.rows).toBeUndefined();
    const view = await import('../../src/pages/' + 'SavedReview.tsx');
    const html = renderToStaticMarkup(createElement(view.SavedCandidate, { row: data.row }));
    expect(html).toContain('Test <em>prompt</em>');
    expect(html).not.toMatch(/onclick|bad\(\)/);
    expect(html).not.toContain('Synthetic explanation');
  });

  it('only serves individual same-origin loopback requests and renders text without exposing the key', async () => {
    const { root } = fixture('QR', [
      { ...sample('QR'), prompt_or_combined_text: 'Test <em>prompt</em>' }, sample('QR', 'second'),
    ]);
    const server = await createServer({
      configFile: false, root, logLevel: 'silent', plugins: [savedReviewPlugin()],
      server: { host: '127.0.0.1', port: 0, hmr: false }, optimizeDeps: { noDiscovery: true },
    });
    try {
      await server.listen();
      const address = server.httpServer!.address();
      if (!address || typeof address === 'string') throw Error('Missing test listener');
      const url = 'http://127.0.0.1:' + address.port + '/__saved-review/QR/all/1';
      const headers = { 'X-Saved-Review': '1', 'Sec-Fetch-Site': 'same-origin' };
      expect((await fetch(url)).status).toBe(404);
      expect((await fetch(url, { headers: { ...headers, Origin: 'https://example.org' } })).status).toBe(404);
      expect((await fetch(url, { headers, method: 'POST' })).status).toBe(404);
      const response = await fetch(url, { headers });
      expect(response.headers.get('cache-control')).toBe('no-store');
      const data = await response.json();
      expect(data).toMatchObject({ total: 2, position: 1, row: { answer: 'B' } });
      expect(data.rows).toBeUndefined();
      const view = await import('../../src/pages/' + 'SavedReview.tsx');
      const html = renderToStaticMarkup(createElement(view.SavedCandidate, { row: data.row }));
      expect(html).toContain('Test <em>prompt</em>');
      expect(html).not.toContain('&lt;em&gt;');
      expect(html).not.toContain('Synthetic explanation');
    } finally {
      await server.close();
    }
  });

  it('keeps all five statements with their answers, explanations and full prompt', () => {
    const statements = Array.from({ length: 5 }, (_, i) => ({
      statement: 'Statement ' + i, answer: i % 2 ? 'Yes' : 'No', explanation: 'Reason ' + i,
    }));
    const { read } = fixture('DM', [
      { ...sample('DM'), format: 'five_yes_no', choices: {}, correct_answer: null, prompt_or_combined_text: 'Full left pane', statements },
      { ...sample('DM', 'excluded'), correct_answer: '' },
      { ...sample('DM', 'unverified'), explanation_source: 'generated' },
    ]);
    const page = read('DM', 'cards', 1);
    expect(page).toMatchObject({ saved: 3, candidates: 2, cards: 1, total: 1 });
    expect(page.row).toMatchObject({ prompt: 'Full left pane', explanation: 'Synthetic explanation', choices: [] });
    expect(page.row?.statements).toEqual(statements.map(({ statement, ...rest }) => ({ text: statement, ...rest })));
    expect(read('DM', 'all', 2).row?.explanation).toBe('');
    expect(read('DM', 'visuals', 1).row).toBeNull();
  });

  it('preserves VR passage order and blocks incomplete groups', () => {
    const questions = Array.from({ length: 4 }, (_, i) => ({ ...sample('VR', 'sample-' + i),
      prompt_or_combined_text: 'Which example supports claim ' + i + '?', choices: { A: 'One', B: 'Two', C: 'Three', D: 'Four' } }));
    const passage = { passage: 'Synthetic passage', questions };
    const { read } = fixture('VR', { passages: [passage] });
    expect(read('VR', 'all', 4)).toMatchObject({ passages: 1, total: 4, position: 4, row: { stimulus: passage.passage } });
    const partial = fixture('VR', { passages: [{ ...passage, questions: questions.slice(0, 3) }] });
    expect(partial.read('VR', 'all', 1)).toMatchObject({ candidates: 0, row: null });
  });

  it('displays interleaved records in homogeneous passage order without changing their approval identity', () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({
      ...sample('VR', 'item-' + i), group_id: 'vrg-' + (i % 2 ? 'a' : 'b').repeat(24),
      stimulus: 'Passage ' + i % 2, prompt_or_combined_text: 'Question number ' + i,
      choices: { A: 'First', B: 'Second', C: 'Third', D: 'Fourth' },
    }));
    const { root } = fixture('VR', rows);
    const inspect = savedReviewReader(root, true);
    for (const [i, original] of [0, 2, 4, 6, 1, 3, 5, 7].entries()) {
      const page = inspect('VR', 'all', i + 1);
      expect(page.row?.prompt).toBe(rows[original].prompt_or_combined_text);
      expect(page.passage).toEqual({ number: Math.floor(i / 4) + 1, question: i % 4 + 1, category: 'Reading Comprehension' });
      expect(page.review?.ticket).toBeTruthy();
    }
  });

  it('restricts human approval to an explicitly enabled reader and a current, complete decision', () => {
    const { read, root, dir } = fixture('DM', [sample('DM'), { ...sample('DM', 'second'), prompt_or_combined_text: 'Another prompt' }]);
    const validate = savedReviewReader(root, true);
    const page = validate('DM', 'all', 1);
    const decision = { ticket: page.review!.ticket, confirmed: true as const, roles: [] };
    expect(read('DM', 'all', 1).review).toBeUndefined();
    expect(() => read('DM', 'all', 1, decision)).toThrow();
    expect(() => validate('DM', 'all', 2, decision)).toThrow();
    expect(() => validate('DM', 'all', 1, { ...decision, ticket: '' })).toThrow();
    expect(validate('DM', 'all', 1, decision).review?.recorded).toBe(true);
    expect(() => validate('DM', 'all', 1, decision)).toThrow();
    expect(validate('DM', 'all', 2).review?.recorded).toBe(false);
    writeFileSync(join(dir, 'approved.json'), '{');
    expect(() => validate('DM', 'all', 1)).toThrow();
  });

  it('never makes a source screenshot available as an exam diagram', () => {
    const { root, dir } = fixture('QR', [{ ...sample('QR'), images: [{ path: 'test.png', view: 'stem-capture' }] }]);
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'assets/test.png'), 'synthetic asset');
    const validate = savedReviewReader(root, true);
    const review = validate('QR', 'all', 1).review!;
    expect(review.media[0].allowed).toEqual(['source-capture']);
    expect(() => validate('QR', 'all', 1, { ticket: review.ticket, confirmed: true, roles: ['question'] })).toThrow();
    writeFileSync(join(dir, 'assets/test.png'), 'different');
    expect(() => validate('QR', 'all', 1, { ticket: review.ticket, confirmed: true, roles: ['source-capture'] })).toThrow();
  });

  it('shows QR tables and counts placement flags independently of source files', () => {
    const { read } = fixture('QR', [{
      ...sample('QR'), tables: [{ location: 'question', caption: 'Test', rows: [['A', 'B'], ['1', '2']] }],
      images: [{ path: 'test.png' }], visuals: [{ location: 'question' }, { location: 'explanation' }],
      privateNote: 'never-return', source_ids: ['hidden-id'],
    }]);
    const page = read('QR', 'visuals', 1);
    expect(page).toMatchObject({ placements: 2, visualRows: 1, row: {
      table: { columns: ['A', 'B'], rows: [['1', '2']] }, questionVisual: true, explanationVisual: true,
    } });
    expect(JSON.stringify(page)).not.toMatch(/test\.png|never-return|hidden-id|assetReviews|sourceDigest/);
  });

  it.each(['bank', 'candidates', 'status', 'integration'])('invalidates a cached section when %s changes', name => {
    const { read, dir } = fixture('DM', [sample('DM')]);
    expect(read('DM', 'all', 1).total).toBe(1);
    writeFileSync(join(dir, name + '.json'), '{}');
    expect(() => read('DM', 'all', 1)).toThrow();
  });

  it('rejects duplicate references, unrecognised sections and symlinked input', () => {
    const duplicate = fixture('DM', [sample('DM'), sample('DM')]);
    expect(() => duplicate.read('DM', 'all', 1)).toThrow('Invalid review candidate');
    const { read, dir } = fixture('QR', [sample('QR')]);
    expect(() => read('MOCK' as ImportSection, 'all', 1)).toThrow('Invalid selection');
    renameSync(join(dir, 'bank.json'), join(dir, 'other.json'));
    symlinkSync(join(dir, 'other.json'), join(dir, 'bank.json'));
    expect(() => read('QR', 'all', 1)).toThrow('Unexpected link');
  });
});
