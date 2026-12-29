import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BANK_VERSION } from '../../server/fixtures.js';
import { authorizeAttemptAsset, createQuestionSource, publicQuestion, resolveImportedAsset, scopeImportedAssets } from '../../server/question-source.js';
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
      options: [{ id: 'A', text: 'Alpha' }, { id: 'B', text: 'Beta' }],
      correct: 'B',
      explanation: 'Beta is the synthetic answer.',
      source: { ref: `${section.toLowerCase()}-synthetic-source`, digest: hash(`${section}:${id}:source`) },
    }],
    exclusions: [],
    summary: { total: 1, imported: 1, excluded: 0, exclusionReasons: {} },
    provenance: {},
  });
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
    writeFileSync(vr, JSON.stringify(seal(document)));

    const source = createQuestionSource([vr], directory, [trustedBundleDigest(document)]);
    expect(source.questionIds('VR')).toEqual(['imported-synthetic-vr-tfct']);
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
    writeFileSync(vr, JSON.stringify(seal(document)));
    const first = createQuestionSource([vr], directory, [trustedBundleDigest(document)]).bankVersion;

    Object.assign(document.questions[0], { groupId: 'vrg-555555555555555555555555' });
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
    writeFileSync(assetPath, 'mutated after source load');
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
