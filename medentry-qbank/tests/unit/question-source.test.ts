import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BANK_VERSION, legacyQuestions } from '../../server/fixtures.js';
import { authorizeAttemptAsset, createQuestionSource, publicQuestion, readImportedAsset, resolveImportedAsset, scopeImportedAssets } from '../../server/question-source.js';
import checkServer from '../e2e/check-server.js';

function bundle(section: 'VR' | 'DM' | 'QR', id: string) {
  return seal({
    schemaVersion: 3,
    generatedAt: '2026-01-01T00:00:00.000Z',
    section,
    questions: [{
      id,
      section,
      category: 'Synthetic provider test',
      renderer: 'single',
      prompt: 'Which synthetic option is correct?',
      options: [{ id: 'A', text: 'Alpha' }, { id: 'B', text: 'Beta' },
        ...(section === 'VR' ? [{ id: 'C', text: 'Gamma' }, { id: 'D', text: 'Delta' }] : [])],
      correct: 'B',
      explanation: 'Beta is the synthetic answer.',
      source: { ref: `${section.toLowerCase()}-synthetic-source`, digest: hash(`${section}:${id}:source`) },
    }],
    exclusions: [] as Array<{ sourceRef: string; sourceDigest: string; reasons: string[] }>,
    summary: { total: 1, imported: 1, excluded: 0, exclusionReasons: {} },
    provenance: {},
  });
}

function completePassage(doc: ReturnType<typeof bundle>) {
  const first = doc.questions[0];
  for (let index = 1; index < 4; index++) {
    doc.questions.push({
      ...structuredClone(first), id: first.id + '-' + index, prompt: first.prompt + ' ' + index,
      source: { ref: first.source.ref + '-' + index, digest: hash(first.source.digest + index) },
    });
  }
  return seal(doc);
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

function hash(value: unknown): string {
  return createHash('sha256').update(typeof value === 'string' ? value : canonical(value)).digest('hex');
}

function assetEntry(section: 'dm' | 'qr', prefix: string, bytes: string, role: 'question' | 'explanation' | 'source-capture', view?: string) {
  const contentDigest = hash(bytes);
  const file = `${prefix}-${contentDigest}.png`;
  return {
    bytes,
    file,
    entry: { path: `assets/${section}/${file}`, contentDigest, role, ...(view ? { view } : {}) },
  };
}

function seal<T extends { questions: Array<{ id: string; source: { ref: string; digest: string } }>; exclusions: unknown[]; summary: Record<string, unknown>; provenance: Record<string, unknown> }>(document: T): T {
  const existingValidationDigest = typeof document.provenance.validationManifestDigest === 'string' ? document.provenance.validationManifestDigest : '';
  document.summary = { total: document.questions.length + document.exclusions.length, imported: document.questions.length, excluded: document.exclusions.length, exclusionReasons: {} };
  document.provenance = {
    validationSchemaVersion: 2,
    validationManifestDigest: existingValidationDigest || hash(`synthetic-validation-manifest:${document.questions.map((question) => question.source.ref).join(':')}`),
    approvedSources: Object.fromEntries(document.questions.map((question) => [question.source.ref, question.source.digest])),
    questionDigests: Object.fromEntries(document.questions.map((question) => [question.id, hash(question)])),
  };
  document.provenance.bundleContentDigest = hash(document);
  return document;
}

function trustedBundleDigest(document: { provenance: Record<string, unknown> }): string {
  return String(document.provenance.bundleContentDigest);
}

describe('local imported question provider', () => {
  it.each([
    ['test', undefined],
    ['development', 'true'],
  ])('ignores inherited bundle settings under NODE_ENV=%s and VITEST=%s', async (mode, vitest) => {
    vi.resetModules();
    try {
      vi.stubEnv('NODE_ENV', mode);
      vi.stubEnv('VITEST', vitest);
      vi.stubEnv('MEDENTRY_IMPORTED_BANK_FILES', 'nonexistent-synthetic.bundle.json');
      vi.stubEnv('MEDENTRY_TRUSTED_BUNDLE_DIGESTS', 'invalid-synthetic-digest');
      vi.stubEnv('MEDENTRY_TRUSTED_VALIDATION_DIGESTS', 'invalid-legacy-digest');
      const source = await import('../../server/question-source.js');
      expect(source.QUESTION_SOURCE).toBe('synthetic-fixtures');
      expect(source.BANK_VERSION).toBe(BANK_VERSION);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('checks both the browser proxy and API before allowing test database mutations', async () => {
    const healthy = {
      ok: true, runtimeMode: 'test', questionSource: 'synthetic-fixtures', bankVersion: BANK_VERSION,
      databaseIdentity: hash(join(process.cwd(), 'data/e2e.sqlite')),
    };
    const fetchHealth = vi.fn(async () => Response.json(healthy));
    vi.stubGlobal('fetch', fetchHealth);
    try {
      await checkServer();
      for (const port of [4173, 5173]) {
        expect(fetchHealth).toHaveBeenCalledWith(`http://127.0.0.1:${port}/api/health`, expect.objectContaining({ redirect: 'error' }));
      }
      for (const mismatch of [
        { ok: false }, { runtimeMode: 'development' }, { questionSource: 'private-local-import' },
        { bankVersion: 'stale' }, { databaseIdentity: hash('another-database') },
      ]) {
        fetchHealth.mockResolvedValueOnce(Response.json({ ...healthy, ...mismatch }));
        await expect(checkServer()).rejects.toThrow('port 4173');
      }
      fetchHealth.mockResolvedValueOnce(Response.json(healthy)).mockResolvedValueOnce(new Response(null, { status: 404 }));
      await expect(checkServer()).rejects.toThrow('port 5173');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses fixtures when no private bundle is configured', () => {
    const source = createQuestionSource();
    expect(source.source).toBe('synthetic-fixtures');
    expect(source.isImportedSection('VR')).toBe(false);
    expect(source.questionIds('VR').length).toBeGreaterThan(0);
  });

  it('uses imported records only for supplied sections and keeps fixture fallback isolated', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm.bundle.json');
    const document = bundle('DM', 'imported-synthetic-dm');
    writeFileSync(dm, JSON.stringify(document));
    const source = createQuestionSource([dm], directory, [trustedBundleDigest(document)]);
    expect(source.source).toBe('private-local-import');
    expect(source.isImportedSection('DM')).toBe(true);
    expect(source.isImportedSection('VR')).toBe(false);
    expect(source.isImportedSection('QR')).toBe(false);
    expect(source.questionIds('DM')).toEqual(['imported-synthetic-dm']);
    expect(source.questionIds('VR').length).toBeGreaterThan(0);
    expect(source.questionById('imported-synthetic-dm')?.correct).toBe('B');
    expect(source.questionById('fx-dm-01')).toBeDefined();
  });

  it('refuses an empty configured import instead of substituting the fixture bank', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-empty-'));
    const file = join(directory, 'empty.bundle.json');
    const document = bundle('DM', 'empty-test');
    document.questions = [];
    writeFileSync(file, JSON.stringify(seal(document)));
    expect(() => createQuestionSource([file], directory, [trustedBundleDigest(document)])).toThrow(/no approved questions/);
  });

  it('preserves auxiliary tables on choice questions and rejects damaged rows', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-supplemental-'));
    const file = join(directory, 'dm.bundle.json');
    const document = bundle('DM', 'supplemental-test');
    const table = { caption: 'Synthetic values', columns: ['Day', 'Value'], rows: [['Monday', '3']] };
    Object.assign(document.questions[0], { table });
    writeFileSync(file, JSON.stringify(seal(document)));
    const source = createQuestionSource([file], directory, [trustedBundleDigest(document)]);
    expect(source.questionById('supplemental-test')?.table).toEqual(table);
    table.rows[0].pop();
    writeFileSync(file, JSON.stringify(seal(document)));
    expect(() => createQuestionSource([file], directory, [trustedBundleDigest(document)])).toThrow(/table is incomplete/);
  });

  it('preserves sealed synthetic VR passage groups and the exact TFCT contract', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-vr-'));
    const vr = join(directory, 'vr.bundle.json');
    const document = bundle('VR', 'imported-synthetic-vr-tfct');
    Object.assign(document.questions[0], {
      groupId: 'vrg-111111111111111111111111',
      renderer: 'tfct',
      stimulus: 'A synthetic provider passage.',
      prompt: 'The passage determines this synthetic statement.',
      options: [
        { id: 'True', text: 'True' },
        { id: 'False', text: 'False' },
        { id: "Can't Tell", text: "Can't Tell" },
      ],
      correct: "Can't Tell",
    });
    writeFileSync(vr, JSON.stringify(completePassage(document)));

    const source = createQuestionSource([vr], directory, [trustedBundleDigest(document)]);
    expect(source.questionIds('VR')).toEqual(document.questions.map(item => item.id));
    expect(source.isImportedSection('VR')).toBe(true);
    expect(source.questionById('imported-synthetic-vr-tfct')).toMatchObject({
      groupId: 'vrg-111111111111111111111111',
      renderer: 'tfct',
      stimulus: 'A synthetic provider passage.',
      correct: "Can't Tell",
    });
    expect(publicQuestion(source.questionById('imported-synthetic-vr-tfct')!)).toMatchObject({
      groupId: 'vrg-111111111111111111111111',
      renderer: 'tfct',
      stimulus: 'A synthetic provider passage.',
    });
    expect(publicQuestion(source.questionById('imported-synthetic-vr-tfct')!)).not.toHaveProperty('correct');
  });

  it('rejects malformed or conflicting synthetic VR passage contracts', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-vr-'));
    const vr = join(directory, 'vr.bundle.json');
    const missingGroup = bundle('VR', 'imported-vr-missing-group');
    Object.assign(missingGroup.questions[0], { stimulus: 'Synthetic passage.' });
    writeFileSync(vr, JSON.stringify(seal(missingGroup)));
    expect(() => createQuestionSource([vr], directory, [trustedBundleDigest(missingGroup)])).toThrow(/VR passage group is invalid/);

    const malformedTfct = bundle('VR', 'imported-vr-malformed-tfct');
    Object.assign(malformedTfct.questions[0], {
      groupId: 'vrg-222222222222222222222222',
      renderer: 'tfct',
      stimulus: 'Synthetic passage.',
      options: [
        { id: 'False', text: 'False' },
        { id: 'True', text: 'True' },
        { id: "Can't Tell", text: "Can't Tell" },
      ],
      correct: 'True',
    });
    writeFileSync(vr, JSON.stringify(seal(malformedTfct)));
    expect(() => createQuestionSource([vr], directory, [trustedBundleDigest(malformedTfct)])).toThrow(/TFCT answer contract is invalid/);

    const conflict = bundle('VR', 'imported-vr-group-first');
    Object.assign(conflict.questions[0], { groupId: 'vrg-333333333333333333333333', stimulus: 'First synthetic passage.' });
    const second = structuredClone(conflict.questions[0]);
    Object.assign(second, {
      id: 'imported-vr-group-second',
      stimulus: 'Conflicting synthetic passage.',
      source: { ref: 'vr-synthetic-source-second', digest: hash('vr-group-second-source') },
    });
    conflict.questions.push(second);
    writeFileSync(vr, JSON.stringify(seal(conflict)));
    expect(() => createQuestionSource([vr], directory, [trustedBundleDigest(conflict)])).toThrow(/inconsistent stimulus text/);
  });

  it('rotates the semantic bank version when a synthetic VR passage group changes', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-vr-'));
    const vr = join(directory, 'vr.bundle.json');
    const document = bundle('VR', 'imported-vr-versioned-group');
    Object.assign(document.questions[0], { groupId: 'vrg-444444444444444444444444', stimulus: 'Versioned synthetic passage.' });
    writeFileSync(vr, JSON.stringify(completePassage(document)));
    const first = createQuestionSource([vr], directory, [trustedBundleDigest(document)]).bankVersion;

    for (const item of document.questions) Object.assign(item, { groupId: 'vrg-555555555555555555555555' });
    writeFileSync(vr, JSON.stringify(seal(document)));
    expect(createQuestionSource([vr], directory, [trustedBundleDigest(document)]).bankVersion).not.toBe(first);
  });

  it('keeps a stable bank version across timestamp, JSON formatting and key-order changes', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm.bundle.json');
    const document = bundle('DM', 'imported-canonical-dm');
    writeFileSync(dm, JSON.stringify(document));
    const trust = trustedBundleDigest(document);
    const firstVersion = createQuestionSource([dm], directory, [trust]).bankVersion;

    document.generatedAt = '2027-05-06T07:08:09.000Z';
    const reordered = {
      provenance: document.provenance,
      summary: document.summary,
      exclusions: document.exclusions,
      questions: document.questions,
      section: document.section,
      generatedAt: document.generatedAt,
      schemaVersion: document.schemaVersion,
    };
    seal(reordered);
    writeFileSync(dm, JSON.stringify(reordered, null, 4));
    expect(createQuestionSource([dm], directory, [trustedBundleDigest(reordered)]).bankVersion).toBe(firstVersion);
  });

  it('rotates the bank version when the observable question order changes', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm.bundle.json');
    const document = bundle('DM', 'imported-order-first');
    const secondQuestion = bundle('DM', 'imported-order-second').questions[0];
    secondQuestion.prompt = 'Which synthetic option comes second?';
    secondQuestion.source.ref = 'dm-synthetic-source-second';
    document.questions.push(secondQuestion);
    seal(document);
    writeFileSync(dm, JSON.stringify(document));
    const trust = trustedBundleDigest(document);
    const firstVersion = createQuestionSource([dm], directory, [trust]).bankVersion;
    expect(createQuestionSource([dm], directory, [trust]).questionIds('DM')).toEqual([
      'imported-order-first',
      'imported-order-second',
    ]);

    document.questions.reverse();
    seal(document);
    writeFileSync(dm, JSON.stringify(document));
    const reversed = createQuestionSource([dm], directory, [trustedBundleDigest(document)]);
    expect(reversed.questionIds('DM')).toEqual(['imported-order-second', 'imported-order-first']);
    expect(reversed.bankVersion).not.toBe(firstVersion);
  });

  it('rotates the bank version for real question, answer and explanation changes', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm.bundle.json');
    const original = bundle('DM', 'imported-content-version-dm');
    writeFileSync(dm, JSON.stringify(original));
    const trust = trustedBundleDigest(original);
    const originalVersion = createQuestionSource([dm], directory, [trust]).bankVersion;

    const mutations = [
      (document: ReturnType<typeof bundle>) => { document.questions[0].prompt = 'A meaningfully different question?'; },
      (document: ReturnType<typeof bundle>) => { document.questions[0].correct = 'A'; },
      (document: ReturnType<typeof bundle>) => { document.questions[0].explanation = 'A meaningfully different explanation.'; },
    ];
    for (const mutate of mutations) {
      const changed = bundle('DM', 'imported-content-version-dm');
      mutate(changed);
      seal(changed);
      writeFileSync(dm, JSON.stringify(changed));
      expect(createQuestionSource([dm], directory, [trustedBundleDigest(changed)]).bankVersion).not.toBe(originalVersion);
    }
  });

  it('rejects malformed bundles before they reach the attempt engine', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const invalid = join(directory, 'invalid.bundle.json');
    writeFileSync(invalid, JSON.stringify({ schemaVersion: 1, section: 'DM', questions: [{ id: 'broken' }] }));
    expect(() => createQuestionSource([invalid], directory, [hash('synthetic-invalid-trust')])).toThrow(/[Ii]mported question/);
  });

  it('requires legacy schema-2 bundles to be regenerated as schema 3', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const legacy = join(directory, 'legacy.bundle.json');
    writeFileSync(legacy, JSON.stringify({ schemaVersion: 2, section: 'DM', questions: [] }));
    expect(() => createQuestionSource([legacy], directory, [hash('synthetic-legacy-trust')]))
      .toThrow(/schema-2.*regenerated as schema 3/);
  });

  it('rejects imported bundle and asset roots redirected through project-local symlinks', () => {
    const repository = mkdtempSync(join(tmpdir(), 'medentry-provider-repository-'));
    const publicRoot = join(repository, 'public', 'redirected-imports');
    const dataRoot = join(repository, 'data');
    mkdirSync(publicRoot, { recursive: true });
    symlinkSync(join(repository, 'public'), dataRoot);
    const redirectedImportedRoot = join(dataRoot, 'redirected-imports');
    const document = bundle('DM', 'imported-symlinked-root');
    const bundlePath = join(publicRoot, 'dm.bundle.json');
    writeFileSync(bundlePath, JSON.stringify(document));

    expect(() => createQuestionSource([bundlePath], redirectedImportedRoot, [trustedBundleDigest(document)], repository))
      .toThrow(/symbolic links/);
    expect(resolveImportedAsset('dm', 'synthetic.png', join(redirectedImportedRoot, 'assets'), repository)).toBeNull();
  });

  it('requires one matching trusted bundle digest per configured bundle in bundle order', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm.bundle.json');
    const qr = join(directory, 'qr.bundle.json');
    const dmDocument = bundle('DM', 'imported-trusted-dm');
    const qrDocument = bundle('QR', 'imported-trusted-qr');
    writeFileSync(dm, JSON.stringify(dmDocument));
    writeFileSync(qr, JSON.stringify(qrDocument));
    const dmTrust = trustedBundleDigest(dmDocument);
    const qrTrust = trustedBundleDigest(qrDocument);

    expect(() => createQuestionSource([dm], directory)).toThrow(/requires one trusted bundle digest/);
    expect(() => createQuestionSource([dm], directory, [hash('mismatched trust')])).toThrow(/does not match its trusted bundle digest/);
    expect(() => createQuestionSource([dm, qr], directory, [qrTrust, dmTrust])).toThrow(/does not match its trusted bundle digest/);
    const source = createQuestionSource([dm, qr], directory, [dmTrust, qrTrust]);
    expect(source.questionIds('DM')).toEqual(['imported-trusted-dm']);
    expect(source.questionIds('QR')).toEqual(['imported-trusted-qr']);
  });

  describe('reconciling independently sealed source decisions', () => {
    type Sample = ReturnType<typeof bundle>;
    function load(...documents: Sample[]) {
      const directory = mkdtempSync(join(tmpdir(), 'provider-decisions-'));
      const paths = documents.map((doc, index) => {
        const file = join(directory, index + '.json');
        writeFileSync(file, JSON.stringify(doc));
        return file;
      });
      return createQuestionSource(paths, directory, documents.map(trustedBundleDigest));
    }

    it('keeps old attempts addressable without listing retired questions for new sessions', () => {
      expect(legacyQuestions.length).toBeGreaterThan(0);
      for (const source of [createQuestionSource(), load(bundle('DM', 'active-import'))]) {
        for (const item of legacyQuestions) {
          expect(source.questionById(item.id)).toEqual(item);
          expect(source.questionIds(item.section)).not.toContain(item.id);
        }
      }
    });

    it('rechecks all four distinct VR siblings, type and option shape in a newly sealed bundle', () => {
      const doc = bundle('VR', 'valid-four');
      Object.assign(doc.questions[0], { groupId: 'vrg-' + '9'.repeat(24), stimulus: 'Synthetic passage' });
      expect(load(completePassage(doc)).questionIds('VR')).toHaveLength(4);
      const invalid = (change: (rows: Sample['questions']) => void, reason: RegExp) => {
        const changed = structuredClone(doc);
        change(changed.questions);
        expect(() => load(seal(changed))).toThrow(reason);
      };
      invalid(rows => rows.pop(), /invalid-vr-passage-size/);
      invalid(rows => Object.assign(rows[3], { groupId: 'vrg-' + '8'.repeat(24) }), /invalid-vr-passage-size/);
      invalid(rows => rows[1].options.pop(), /invalid-vr-choice-options/);
      invalid(rows => { rows[2].prompt = rows[1].prompt; }, /duplicate-vr-question/);
      invalid(rows => Object.assign(rows[1], {
        renderer: 'tfct', correct: 'True', options: ['True', 'False', "Can't Tell"].map(id => ({ id, text: id })),
      }), /mixed-vr-question-types/);
    });

    it.each(['DM', 'QR'] as const)('rejects conflicting or indistinguishable approved %s options', section => {
      const doc = bundle(section, 'bad-options');
      Object.assign(doc.questions[0], { statements: [{ id: 's1', text: 'Unexpected' }] });
      expect(() => load(seal(doc))).toThrow(/conflicting answer formats/);
      const duplicate = bundle(section, 'duplicate-options');
      duplicate.questions[0].options = [{ id: 'A', text: 'First option' }, { id: 'B', text: 'First  option' }];
      expect(() => load(seal(duplicate))).toThrow(/single-choice answer/);
    });

    it.each(['DM', 'QR'] as const)('distinguishes an omitted %s stimulus from invisible content', section => {
      const doc = bundle(section, 'optional-stimulus');
      Object.assign(doc.questions[0], { stimulus: '  ' });
      expect(load(seal(doc)).questionById('optional-stimulus')?.stimulus).toBeUndefined();
      Object.assign(doc.questions[0], { stimulus: '\u200b\u2060' });
      expect(() => load(seal(doc))).toThrow(/stimulus/);
    });

    it('rejects invisible required fields and duplicate visible choices in sealed questions', () => {
      const blank = ' \u200b\u2060\u200b ';
      for (const field of ['prompt', 'category', 'explanation'] as const) {
        const doc = bundle('QR', 'invisible-' + field);
        doc.questions[0][field] = blank;
        expect(() => load(seal(doc)), field).toThrow(/missing required fields/);
      }
      const dm = bundle('DM', 'invisible-choice');
      dm.questions[0].options[0].text = blank;
      expect(() => load(seal(dm))).toThrow(/option is incomplete/);
      dm.questions[0].options[0].text = 'Be\u200bta';
      expect(() => load(seal(dm))).toThrow(/single-choice answer/);
      for (const mark of ['\u00ad', '\u200e', '\u061c', '\u0007']) {
        dm.questions[0].options[0].text = 'Be' + mark + 'ta';
        expect(() => load(seal(dm))).toThrow(/single-choice answer/);
      }
      dm.questions[0].options[0] = { id: 'B\u2060', text: 'First choice' };
      expect(() => load(seal(dm))).toThrow(/single-choice answer/);
      dm.questions[0].options[0].id = 'B\u200e';
      expect(() => load(seal(dm))).toThrow(/single-choice answer/);
      const qr = bundle('QR', 'invisible-cell');
      const table = { caption: 'Practice rates', columns: ['Day', 'Rate'], rows: [['Monday', blank]] };
      Object.assign(qr.questions[0], { table });
      expect(() => load(seal(qr))).toThrow(/table is incomplete/);
      table.rows[0][1] = '0';
      qr.questions[0].prompt = 'Compare\u200b the rates for 월요일.';
      expect(load(seal(qr)).questionById('invisible-cell')?.prompt).toBe(qr.questions[0].prompt);
    });

    function exclude(document: Sample, source: Sample['questions'][number]['source'], reasons: string[]) {
      const provenance: Record<string, unknown> = document.provenance;
      delete provenance.bundleContentDigest;
      document.exclusions = [{ sourceRef: source.ref, sourceDigest: source.digest, reasons }];
      document.summary = { total: 2, imported: 1, excluded: 1,
        exclusionReasons: Object.fromEntries(reasons.map(reason => [reason, 1])) };
      provenance.bundleContentDigest = hash(document);
      return document;
    }

    it('rejects two revisions of a source under distinct question IDs in either order', () => {
      const a = bundle('DM', 'synthetic-first');
      const b = bundle('DM', 'synthetic-changed');
      expect(() => load(a, b)).toThrow(/conflicting source decisions/i);
      expect(() => load(b, a)).toThrow(/conflicting source decisions/i);
      b.questions[0].source.ref += '-unrelated';
      expect(() => load(a, seal(b))).toThrow(/duplicate imported question content/i);
      b.questions[0].prompt = 'Which synthetic option is unrelated?';
      expect(load(a, seal(b)).questionIds('DM')).toEqual(['synthetic-first', 'synthetic-changed']);
    });

    it('does not resurrect a withdrawn approval by loading two different snapshots', () => {
      const a = bundle('QR', 'synthetic-first');
      const b = bundle('QR', 'synthetic-other');
      b.questions[0].source.ref += '-other';
      const source = a.questions[0].source;
      for (const digest of [source.digest, hash('revised')]) {
        exclude(seal(b), { ...source, digest }, ['not-explicitly-validated']);
        expect(() => load(a, b)).toThrow(/conflicting source decisions/i);
        expect(() => load(b, a)).toThrow(/conflicting source decisions/i);
      }
      exclude(seal(b), source, ['duplicate-source-ref']);
      expect(() => load(b, a)).toThrow(/conflicting source decisions/i);
      expect(load(b).questionIds('QR')).toEqual(['synthetic-other']);
    });

    it('allows only a local exact redundant DM or QR copy to be excluded beside an approval', () => {
      for (const section of ['DM', 'QR', 'VR'] as const) {
        const doc = bundle(section, 'synthetic-first');
        if (section === 'VR') Object.assign(doc.questions[0], { groupId: 'vrg-' + '1'.repeat(24), stimulus: 'Synthetic' });
        const source = doc.questions[0].source;
        exclude(seal(doc), source, ['duplicate-source-ref']);
        if (section === 'VR') expect(() => load(doc)).toThrow(/conflicting source decisions/i);
        else expect(load(doc).questionIds(section)).toEqual(['synthetic-first']);
        exclude(seal(doc), { ...source, digest: hash('revised') }, ['duplicate-source-ref']);
        expect(() => load(doc)).toThrow(/conflicting source decisions/i);
        exclude(seal(doc), source, ['duplicate-source-ref', 'source-not-validated']);
        expect(() => load(doc)).toThrow(/conflicting source decisions/i);
      }
    });

    it('keeps independently reviewed VR groups separate across bundles', () => {
      const a = bundle('VR', 'synthetic-first');
      const b = bundle('VR', 'synthetic-second');
      b.questions[0].source.ref += '-other';
      for (const doc of [a, b]) {
        Object.assign(doc.questions[0], { groupId: 'vrg-' + '2'.repeat(24), stimulus: 'Synthetic passage' });
        completePassage(doc);
      }
      expect(() => load(a, b)).toThrow(/passage.*bundles/i);
      expect(() => load(b, a)).toThrow(/passage.*bundles/i);
      for (const item of b.questions) Object.assign(item, { groupId: 'vrg-' + '3'.repeat(24) });
      expect(() => load(a, seal(b))).toThrow(/duplicate imported question content/i);
      for (const item of b.questions) Object.assign(item, { stimulus: 'A different synthetic passage.' });
      expect(load(a, seal(b)).questionIds('VR')).toEqual([...a.questions, ...b.questions].map(item => item.id));
    });

    it('blocks re-labelled copies across files but preserves numerical variants', () => {
      const a = bundle('QR', 'first');
      const b = bundle('QR', 'second');
      b.questions[0].source.ref += '-other';
      a.questions[0].prompt = 'What is 3.5 times the rate?';
      b.questions[0].prompt = ' WHAT is  3.5 times the RATE. ';
      b.questions[0].options.reverse();
      expect(() => load(seal(a), seal(b))).toThrow(/duplicate imported question content/i);
      b.questions[0].prompt = 'What is 35 times the rate?';
      expect(load(seal(a), seal(b)).questionIds('QR')).toEqual(['first', 'second']);
    });

    it('rejects duplicate JSON decisions even when the final property would match the seal', () => {
      const directory = mkdtempSync(join(tmpdir(), 'provider-duplicate-'));
      const file = join(directory, 'ambiguous.json');
      const doc = bundle('DM', 'synthetic-first');
      writeFileSync(file, JSON.stringify(doc).replace('"questions":', '"questions":[],"questions":'));
      expect(() => createQuestionSource([file], directory, [trustedBundleDigest(doc)])).toThrow(/duplicate key in import JSON/i);
    });
  });

  it('rejects unsealed or post-import edited bundles', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const unsealed = join(directory, 'unsealed.bundle.json');
    const ignoredDocument = bundle('DM', 'ignored');
    writeFileSync(unsealed, JSON.stringify({ schemaVersion: 1, section: 'DM', questions: ignoredDocument.questions }));
    expect(() => createQuestionSource([unsealed], directory, [trustedBundleDigest(ignoredDocument)])).toThrow(/Invalid imported question bundle/);

    const edited = join(directory, 'edited.bundle.json');
    const document = bundle('DM', 'imported-edited-dm');
    document.questions[0].prompt = 'Changed after the validated import was sealed.';
    writeFileSync(edited, JSON.stringify(document));
    expect(() => createQuestionSource([edited], directory, [trustedBundleDigest(document)])).toThrow(/provenance does not match/);
  });

  it('rejects a locally recomputed structural seal unless the out-of-band bundle digest is re-approved', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const file = join(directory, 'recomputed.bundle.json');
    const document = bundle('DM', 'imported-recomputed-dm');
    const approvedDigest = trustedBundleDigest(document);
    document.questions[0].prompt = 'A locally altered synthetic question.';
    seal(document);
    writeFileSync(file, JSON.stringify(document));

    expect(trustedBundleDigest(document)).not.toBe(approvedDigest);
    expect(() => createQuestionSource([file], directory, [approvedDigest])).toThrow(/trusted bundle digest/);
  });

  it('rejects sealed exclusion records whose reason summary is inconsistent', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const file = join(directory, 'invalid-exclusions.bundle.json');
    const document = bundle('DM', 'imported-invalid-exclusions');
    (document.exclusions as unknown[]).push({ sourceRef: 'dm-excluded', sourceDigest: hash('excluded source'), reasons: ['synthetic-reason'] });
    seal(document);
    writeFileSync(file, JSON.stringify(document));

    expect(() => createQuestionSource([file], directory, [trustedBundleDigest(document)])).toThrow(/exclusion summary is inconsistent/);
  });

  it('rejects duplicate option ids and answers outside the option set', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const duplicate = join(directory, 'duplicate.bundle.json');
    const invalid = bundle('DM', 'imported-invalid-dm');
    invalid.questions[0].options = [{ id: 'A', text: 'Alpha' }, { id: 'A', text: 'Beta' }];
    invalid.questions[0].correct = 'Z';
    writeFileSync(duplicate, JSON.stringify(seal(invalid)));
    expect(() => createQuestionSource([duplicate], directory, [trustedBundleDigest(invalid)])).toThrow(/single-choice answer is invalid/);
  });

  it('preserves imported five-statement explanations', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm-statements.bundle.json');
    const document = bundle('DM', 'imported-statement-explanations');
    Object.assign(document.questions[0], {
      renderer: 'yesno',
      statements: Array.from({ length: 5 }, (_, index) => ({ id: `s${index + 1}`, text: `Statement ${index + 1}` })),
      correct: { s1: 'Yes', s2: 'No', s3: 'Yes', s4: 'No', s5: 'Yes' },
      statementExplanations: { s1: 'First explanation.', s5: 'Fifth explanation.' },
    });
    delete (document.questions[0] as Partial<(typeof document.questions)[number]>).options;
    writeFileSync(dm, JSON.stringify(seal(document)));
    const source = createQuestionSource([dm], directory, [trustedBundleDigest(document)]);
    expect(source.questionById('imported-statement-explanations')?.statementExplanations).toEqual({
      s1: 'First explanation.',
      s5: 'Fifth explanation.',
    });
  });

  it('rewrites reviewed private asset references to the guarded API route', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm-assets.bundle.json');
    const assetDirectory = join(directory, 'assets', 'dm');
    mkdirSync(assetDirectory, { recursive: true });
    const asset = assetEntry('dm', 'imported-synthetic-01', 'synthetic image', 'source-capture');
    writeFileSync(join(assetDirectory, asset.file), asset.bytes);
    const document = bundle('DM', 'imported-synthetic-assets');
    Object.assign(document.questions[0], { assets: [asset.entry] });
    writeFileSync(dm, JSON.stringify(seal(document)));
    const source = createQuestionSource([dm], directory, [trustedBundleDigest(document)]);
    expect(source.questionById('imported-synthetic-assets')?.assets).toEqual([{
      path: `/api/imported-assets/dm/${asset.file}`,
      role: 'source-capture',
    }]);
    expect(resolveImportedAsset('dm', asset.file, join(directory, 'assets'))).toBe(realpathSync(join(assetDirectory, asset.file)));
    expect(resolveImportedAsset('dm', '../escape.png', join(directory, 'assets'))).toBeNull();
  });

  it('rejects arbitrary asset filenames and content-digest mismatches while loading', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm-assets.bundle.json');
    const assetDirectory = join(directory, 'assets', 'dm');
    mkdirSync(assetDirectory, { recursive: true });
    const asset = assetEntry('dm', 'approved-asset', 'reviewed image bytes', 'question');
    writeFileSync(join(assetDirectory, 'arbitrary.png'), asset.bytes);
    const arbitraryName = bundle('DM', 'imported-arbitrary-asset');
    Object.assign(arbitraryName.questions[0], { assets: [{ ...asset.entry, path: 'assets/dm/arbitrary.png' }] });
    writeFileSync(dm, JSON.stringify(seal(arbitraryName)));
    expect(() => createQuestionSource([dm], directory, [trustedBundleDigest(arbitraryName)])).toThrow(/asset path is invalid/);

    writeFileSync(join(assetDirectory, asset.file), asset.bytes);
    const mismatchedDigest = bundle('DM', 'imported-mismatched-asset-digest');
    Object.assign(mismatchedDigest.questions[0], { assets: [{ ...asset.entry, contentDigest: hash('different digest') }] });
    writeFileSync(dm, JSON.stringify(seal(mismatchedDigest)));
    expect(() => createQuestionSource([dm], directory, [trustedBundleDigest(mismatchedDigest)])).toThrow(/asset digest is invalid/);

    writeFileSync(join(assetDirectory, asset.file), 'changed after import');
    const changedBytes = bundle('DM', 'imported-changed-asset');
    Object.assign(changedBytes.questions[0], { assets: [asset.entry] });
    writeFileSync(dm, JSON.stringify(seal(changedBytes)));
    expect(() => createQuestionSource([dm], directory, [trustedBundleDigest(changedBytes)])).toThrow(/asset bytes do not match/);
  });

  it('keeps provider answers, choices, membership and diagram roles unchanged across consumer edits', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const file = join(directory, 'dm.json');
    const dm = bundle('DM', 'reviewed-test-record');
    const diagram = assetEntry('dm', 'diagram', 'immutable synthetic bytes', 'explanation');
    mkdirSync(join(directory, 'assets', 'dm'), { recursive: true });
    writeFileSync(join(directory, diagram.entry.path), diagram.bytes);
    Object.assign(dm.questions[0], { assets: [diagram.entry] });
    writeFileSync(file, JSON.stringify(seal(dm)));
    const provider = createQuestionSource([file], directory, [trustedBundleDigest(dm)]);
    const item = provider.questionById('reviewed-test-record')!;
    const expected = structuredClone(item);
    const exposed = publicQuestion(item);
    item.correct = 'A';
    item.assets![0].role = 'question';
    exposed.options!.reverse();
    item.section = 'QR';
    expect(provider.questionById('reviewed-test-record')).toEqual(expected);
    expect(provider.questionIds('DM')).toEqual(['reviewed-test-record']);
    expect(publicQuestion(provider.questionById('reviewed-test-record')!).assets).toEqual([]);
  });

  it('rejects an empty or malformed asset list without reassigning asset roles', () => {
    const attempt = { id: 'synthetic-only', status: 'submitted', bankVersion: 'retired' };
    const request = { attemptId: attempt.id, section: 'qr', role: 'question', file: `image-${hash('image')}.png` };
    const ok = { role: 'question', path: `/api/imported-assets/qr/${request.file}` };
    for (const assets of [[], [null], 'broken', [ok, null], [undefined, ok], [{ ...ok, path: 42 }]]) {
      const row = { section: 'QR', assets } as Parameters<typeof authorizeAttemptAsset>[3][number];
      expect(authorizeAttemptAsset(attempt, 'new', request, [row])).toBeNull();
      expect(scopeImportedAssets(row, attempt.id, ['question']).assets).toBeUndefined();
    }
  });

  it.each([
    ['stem-capture', 'question'], ['review screenshot', 'explanation'],
    ['explanation diagram', 'question'], ['question diagram', 'explanation'],
    ['stem-ca\u200bpture', 'question'], ['review scre\u00adenshot', 'explanation'],
    ['explanat\u200dion diagram', 'question'], ['qu\u2066estion diagram', 'explanation'],
    ['scree\ufe0fnshot', 'question'], ['que\u0007stion', 'explanation'],
    ['review\u200bscree\u00adnshot', 'question'], ['ques\u200btion\u200bdiagram', 'explanation'],
    ['scree\u001b[31mnshot', 'question'], ['quest\u009b0mion diagram', 'explanation'],
  ] as const)('blocks a historic %s image marked as %s on both saved and current attempts', (view, role) => {
    const file = `image-${hash('synthetic image')}.png`;
    const row = { section: 'QR', assets: [{ view, role, path: '/api/imported-assets/qr/' + file }] };
    const request = { attemptId: 'synthetic-only', section: 'qr', role, file };
    expect(scopeImportedAssets(row, request.attemptId, ['question', 'explanation']).assets).toBeUndefined();
    for (const status of ['active', 'transition', 'submitted']) {
      const attempt = { id: request.attemptId, status, bankVersion: status === 'submitted' ? 'retired' : 'current' };
      expect(authorizeAttemptAsset(attempt, 'current', request, [row])).toBeNull();
    }
  });

  it.each(['DM', 'QR'] as const)('checks the approved role of each distinct image within a %s question', section => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const path = join(directory, 'synthetic.json');
    const folder = section === 'DM' ? 'dm' : 'qr';
    mkdirSync(join(directory, 'assets', folder), { recursive: true });
    const original = assetEntry(folder, 'original', 'shared synthetic artwork', 'question');
    const renamed = assetEntry(folder, 'renamed', original.bytes, 'question');
    for (const item of [original, renamed]) writeFileSync(join(directory, item.entry.path), item.bytes);
    const load = (assets: typeof original.entry[]) => {
      const document = bundle(section, 'synthetic-artwork');
      Object.assign(document.questions[0], { assets });
      writeFileSync(path, JSON.stringify(seal(document)));
      return createQuestionSource([path], directory, [trustedBundleDigest(document)]);
    };
    expect(load([original.entry, renamed.entry]).questionById('synthetic-artwork')?.assets).toHaveLength(2);
    for (const role of ['source-capture', 'explanation'] as const) {
      const restricted = { ...renamed.entry, role };
      expect(() => load([original.entry, restricted])).toThrow(/conflicting asset roles/);
      expect(() => load([restricted, original.entry])).toThrow(/conflicting asset roles/);
    }
  });

  it.each([
    ['source-capture', 'question'], ['source-capture', 'explanation'], ['explanation', 'question'],
  ] as const)('keeps %s bytes out of %s URLs in saved and current questions', (restricted, role) => {
    const digest = hash('shared synthetic artwork');
    const request = { attemptId: 'synthetic-only', section: 'qr', role, file: `renamed-${digest}.png` };
    const original = { role: restricted, path: `/api/imported-assets/qr/original-${digest}.png` };
    const alias = { role, path: '/api/imported-assets/qr/' + request.file };
    const submitted = { id: request.attemptId, status: 'submitted', bankVersion: 'retired' };
    const valid = { section: 'QR', assets: [alias, { ...original, role }] };
    expect(scopeImportedAssets(valid, request.attemptId, ['question', 'explanation']).assets).toHaveLength(2);
    expect(authorizeAttemptAsset(submitted, 'current', request, [valid])).toEqual({ section: 'QR', file: request.file });
    for (const assets of [[original, alias], [alias, original]]) {
      const row = { section: 'QR', assets };
      expect(scopeImportedAssets(row, request.attemptId, ['question', 'explanation']).assets).toBeUndefined();
      expect(authorizeAttemptAsset(submitted, 'current', request, [row])).toBeNull();
      for (const status of ['active', 'transition']) {
        expect(authorizeAttemptAsset({ ...submitted, status, bankVersion: 'current' }, 'current', request, [row])).toBeNull();
      }
    }
  });

  it('fails closed if an imported asset changes after the provider has loaded', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm-assets.bundle.json');
    const assetDirectory = join(directory, 'assets', 'dm');
    mkdirSync(assetDirectory, { recursive: true });
    const asset = assetEntry('dm', 'serve-asset', 'stable served bytes', 'question');
    const assetPath = join(assetDirectory, asset.file);
    writeFileSync(assetPath, asset.bytes);
    const document = bundle('DM', 'imported-serve-asset');
    Object.assign(document.questions[0], { assets: [asset.entry] });
    writeFileSync(dm, JSON.stringify(seal(document)));
    createQuestionSource([dm], directory, [trustedBundleDigest(document)]);

    expect(resolveImportedAsset('dm', asset.file, join(directory, 'assets'))).toBe(realpathSync(assetPath));
    const checked = readImportedAsset('dm', asset.file, join(directory, 'assets'));
    writeFileSync(assetPath, 'mutated after source load');
    expect(checked).toEqual(Buffer.from(asset.bytes));
    expect(readImportedAsset('dm', asset.file, join(directory, 'assets'))).toBeNull();
    expect(resolveImportedAsset('dm', asset.file, join(directory, 'assets'))).toBeNull();
  });

  it('ignores asset path-only noise but rotates the bank version when asset bytes change', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm-assets.bundle.json');
    const assetDirectory = join(directory, 'assets', 'dm');
    mkdirSync(assetDirectory, { recursive: true });
    const firstAsset = assetEntry('dm', 'asset-first-name', 'first semantic image', 'question', 'practice');
    writeFileSync(join(assetDirectory, firstAsset.file), firstAsset.bytes);
    const document = bundle('DM', 'imported-asset-version');
    Object.assign(document.questions[0], { assets: [firstAsset.entry] });
    writeFileSync(dm, JSON.stringify(seal(document)));
    const trust = trustedBundleDigest(document);
    const firstVersion = createQuestionSource([dm], directory, [trust]).bankVersion;

    const renamedAsset = assetEntry('dm', 'asset-renamed-only', firstAsset.bytes, 'question', 'practice');
    writeFileSync(join(assetDirectory, renamedAsset.file), renamedAsset.bytes);
    Object.assign(document.questions[0], { assets: [renamedAsset.entry] });
    seal(document);
    writeFileSync(dm, JSON.stringify(document));
    expect(createQuestionSource([dm], directory, [trustedBundleDigest(document)]).bankVersion).toBe(firstVersion);

    const changedAsset = assetEntry('dm', 'asset-new-content', 'second semantic image', 'question', 'practice');
    writeFileSync(join(assetDirectory, changedAsset.file), changedAsset.bytes);
    Object.assign(document.questions[0], { assets: [changedAsset.entry] });
    seal(document);
    writeFileSync(dm, JSON.stringify(document));
    expect(createQuestionSource([dm], directory, [trustedBundleDigest(document)]).bankVersion).not.toBe(firstVersion);
  });

  it('rotates the bank version when a question\'s observable asset order changes', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm-assets.bundle.json');
    const assetDirectory = join(directory, 'assets', 'dm');
    mkdirSync(assetDirectory, { recursive: true });
    const questionAsset = assetEntry('dm', 'ordered-question', 'ordered question image', 'question');
    const explanationAsset = assetEntry('dm', 'ordered-explanation', 'ordered explanation image', 'explanation');
    for (const asset of [questionAsset, explanationAsset]) writeFileSync(join(assetDirectory, asset.file), asset.bytes);
    const document = bundle('DM', 'imported-asset-order');
    Object.assign(document.questions[0], { assets: [questionAsset.entry, explanationAsset.entry] });
    writeFileSync(dm, JSON.stringify(seal(document)));
    const trust = trustedBundleDigest(document);
    const first = createQuestionSource([dm], directory, [trust]);
    expect(first.questionById('imported-asset-order')?.assets?.map((asset) => asset.role)).toEqual(['question', 'explanation']);

    Object.assign(document.questions[0], { assets: [explanationAsset.entry, questionAsset.entry] });
    seal(document);
    writeFileSync(dm, JSON.stringify(document));
    const reversed = createQuestionSource([dm], directory, [trustedBundleDigest(document)]);
    expect(reversed.questionById('imported-asset-order')?.assets?.map((asset) => asset.role)).toEqual(['explanation', 'question']);
    expect(reversed.bankVersion).not.toBe(first.bankVersion);
  });

  it('preserves only allowlisted, explicitly reviewed render roles', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const dm = join(directory, 'dm-render-assets.bundle.json');
    const assetDirectory = join(directory, 'assets', 'dm');
    mkdirSync(assetDirectory, { recursive: true });
    const questionAsset = assetEntry('dm', 'question', 'synthetic question image', 'question');
    const explanationAsset = assetEntry('dm', 'explanation', 'synthetic explanation image', 'explanation');
    const captureAsset = assetEntry('dm', 'capture', 'synthetic capture image', 'source-capture');
    for (const asset of [questionAsset, explanationAsset, captureAsset]) writeFileSync(join(assetDirectory, asset.file), asset.bytes);
    const document = bundle('DM', 'imported-synthetic-render-assets');
    Object.assign(document.questions[0], { assets: [
      questionAsset.entry,
      explanationAsset.entry,
      captureAsset.entry,
    ] });
    writeFileSync(dm, JSON.stringify(seal(document)));
    const source = createQuestionSource([dm], directory, [trustedBundleDigest(document)]);
    const imported = source.questionById('imported-synthetic-render-assets')!;
    expect(imported.assets?.map((asset) => asset.role)).toEqual(['question', 'explanation', 'source-capture']);
    expect(publicQuestion(imported).assets?.map((asset) => asset.role)).toEqual(['question']);

    for (const view of ['explanation diagram', 'stem-capture', 'Review Screenshot', ['question diagram'],
      'explan\u200bation diagram', 'stem-capt\u200fure', 'review scre\u200censhot']) {
      Object.assign(document.questions[0], { assets: [{ ...questionAsset.entry, view }] });
      writeFileSync(dm, JSON.stringify(seal(document)));
      expect(() => createQuestionSource([dm], directory, [trustedBundleDigest(document)])).toThrow(/asset view is invalid/);
    }

    Object.assign(document.questions[0], { assets: [{ ...questionAsset.entry, role: 'thumbnail' }] });
    writeFileSync(dm, JSON.stringify(seal(document)));
    expect(() => createQuestionSource([dm], directory, [trustedBundleDigest(document)])).toThrow(/asset is invalid/);
  });

  it('scopes renderable URLs to an attempt and authorizes by status, role, section and membership', () => {
    const attemptId = '11111111-1111-4111-8111-111111111111';
    const otherAttemptId = '22222222-2222-4222-8222-222222222222';
    const bankVersion = 'local-import-synthetic';
    const questionFile = `question-${hash('question bytes')}.png`;
    const explanationFile = `explanation-${hash('explanation bytes')}.png`;
    const captureFile = `capture-${hash('capture bytes')}.png`;
    const question = {
      section: 'DM' as const,
      assets: [
        { path: `/api/imported-assets/dm/${questionFile}`, role: 'question' as const },
        { path: `/api/imported-assets/dm/${explanationFile}`, role: 'explanation' as const },
        { path: `/api/imported-assets/dm/${captureFile}`, role: 'source-capture' as const },
      ],
    };
    const activeClient = scopeImportedAssets(question, attemptId, ['question']);
    expect(activeClient.assets).toEqual([{
      path: `/api/attempts/${attemptId}/imported-assets/question/dm/${questionFile}`,
      role: 'question',
    }]);
    const reviewClient = scopeImportedAssets(question, attemptId, ['question', 'explanation']);
    expect(reviewClient.assets?.map((asset) => [asset.role, asset.path])).toEqual([
      ['question', `/api/attempts/${attemptId}/imported-assets/question/dm/${questionFile}`],
      ['explanation', `/api/attempts/${attemptId}/imported-assets/explanation/dm/${explanationFile}`],
    ]);

    const active = { id: attemptId, status: 'active', bankVersion };
    const transition = { id: attemptId, status: 'transition', bankVersion };
    const submitted = { id: attemptId, status: 'submitted', bankVersion: 'older-bank' };
    const request = { attemptId, role: 'question', section: 'dm', file: questionFile };
    expect(authorizeAttemptAsset(active, bankVersion, request, [question])).toEqual({ section: 'DM', file: questionFile });
    expect(authorizeAttemptAsset(transition, bankVersion, request, [question])).toEqual({ section: 'DM', file: questionFile });
    expect(authorizeAttemptAsset(submitted, bankVersion, { ...request, role: 'explanation', file: explanationFile }, [question])).toEqual({ section: 'DM', file: explanationFile });

    expect(authorizeAttemptAsset(active, bankVersion, { ...request, role: 'explanation', file: explanationFile }, [question])).toBeNull();
    expect(authorizeAttemptAsset({ ...active, bankVersion: 'stale-bank' }, bankVersion, request, [question])).toBeNull();
    expect(authorizeAttemptAsset(active, bankVersion, { ...request, attemptId: otherAttemptId }, [question])).toBeNull();
    expect(authorizeAttemptAsset(active, bankVersion, { ...request, role: 'source-capture', file: captureFile }, [question])).toBeNull();
    expect(authorizeAttemptAsset(active, bankVersion, { ...request, section: 'qr' }, [question])).toBeNull();
    expect(authorizeAttemptAsset(active, bankVersion, { ...request, file: `other-${hash('other bytes')}.png` }, [question])).toBeNull();
    expect(authorizeAttemptAsset(active, bankVersion, { ...request, file: 'arbitrary.png' }, [question])).toBeNull();
    expect(authorizeAttemptAsset(active, bankVersion, request, [{ section: 'DM', assets: [] }])).toBeNull();
  });

  it('rejects empty and ragged imported tables', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-provider-'));
    const tableFile = join(directory, 'table.bundle.json');
    const document = bundle('QR', 'imported-invalid-table');
    Object.assign(document.questions[0], { renderer: 'table', table: { caption: '', columns: [], rows: [] } });
    writeFileSync(tableFile, JSON.stringify(seal(document)));
    expect(() => createQuestionSource([tableFile], directory, [trustedBundleDigest(document)])).toThrow(/table is incomplete/);
    Object.assign(document.questions[0], { table: { caption: '', columns: ['A', 'B'], rows: [['Only one']] } });
    writeFileSync(tableFile, JSON.stringify(seal(document)));
    expect(() => createQuestionSource([tableFile], directory, [trustedBundleDigest(document)])).toThrow(/table is incomplete/);
    Object.assign(document.questions[0], { table: { caption: '', columns: ['A', 'B'], rows: [['One', 'Two']] } });
    writeFileSync(tableFile, JSON.stringify(seal(document)));
    expect(() => createQuestionSource([tableFile], directory, [trustedBundleDigest(document)])).toThrow(/table is incomplete/);
  });
});
