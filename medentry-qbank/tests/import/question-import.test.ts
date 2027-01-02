import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createQuestionSource } from '../../server/question-source.js';
import type { SourceRecord, ValidationManifest } from '../../scripts/question-import/contract.js';
import { conflictsWithView, parseImportJson } from '../../scripts/question-import/contract.js';
import { importSource, resolveImportCliOutputs } from '../../scripts/question-import/import-bank.js';
import { assertOutputWithin, auditSource, candidateManifest, displayText, recordsFromRoot, resolveAuditCliOutput } from '../../scripts/question-import/validate.js';

function cleanRecord(): SourceRecord {
  return {
    section: 'DM',
    format: 'single_choice',
    prompt_or_combined_text: 'Which synthetic option follows?',
    choices: { A: 'Alpha', B: 'Beta', C: 'Gamma', D: 'Delta' },
    correct_answer: 'Beta',
    explanation: 'Beta follows from the synthetic rule.',
    explanation_read: { status: 'captured', reason: '' },
    check: [],
    source_ids: ['synthetic-record-1'],
    suggested_topics: ['Synthetic logic'],
    images: [{ path: 'capture.png', view: 'practice' }],
    visuals: [],
  };
}

function approvedManifest(audit: ReturnType<typeof auditSource>[number], role: 'question' | 'explanation' | 'source-capture' = 'source-capture'): ValidationManifest {
  return {
    schemaVersion: 2,
    section: 'DM',
    entries: {
      [audit.sourceRef]: {
        validated: true,
        sourceDigest: audit.sourceDigest,
        mediaReviewed: true,
        assetReviews: {
          'asset-01': {
            sourcePath: 'capture.png',
            contentDigest: audit.assets[0].contentDigest,
            mediaReviewed: true,
            role,
          },
        },
      },
    },
  };
}

it('preserves complete QR units and rejects changed membership, partial approvals or inconsistent shared data', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'qr-unit-')));
  const root = join(dir, 'data', 'imported');
  mkdirSync(root, { recursive: true });
  const group = 'qrg-' + 'a'.repeat(24);
  const rows = [1, 2, 3, 4].map(n => ({
    ...cleanRecord(), section: 'QR', group_id: group, source_ids: ['item-' + n], images: [],
    stimulus: 'Each tile costs five dollars.', prompt_or_combined_text: 'Cost of ' + n + ' tiles?',
    choices: ['5', '10', '15', '20', '25'], correct_answer: 'ABCD'[n-1],
    explanation: n + ' times 5 gives ' + n*5 + ' dollars.',
  }));
  const audits = auditSource(rows, 'QR');
  const manifest: ValidationManifest = { schemaVersion: 2, section: 'QR', entries: Object.fromEntries(
    audits.map(a => [a.sourceRef, { validated: true, sourceDigest: a.sourceDigest }]),
  ) };
  const run = (input: SourceRecord[]) => importSource(input, 'QR', manifest, root, join(root, 'assets', 'qr'), root);
  const result = run(rows);
  expect(result.questions.map(q => q.groupId)).toEqual(Array(4).fill(group));
  const file = join(root, 'unit.json');
  writeFileSync(file, JSON.stringify(result));
  const provider = createQuestionSource([file], root, [result.provenance.bundleContentDigest]);
  expect(provider.questionIds('QR').map(id => provider.questionById(id)?.groupId)).toEqual(Array(4).fill(group));
  expect(run(rows.slice(1)).questions).toHaveLength(0);
  expect(run([rows[0], rows[1], rows[2], rows[2]]).questions).toHaveLength(0);
  expect(run([...rows].reverse()).questions).toHaveLength(0);
  expect(run([...rows.slice(0, 3), { ...rows[3], stimulus: 'Different cost.' }]).questions).toHaveLength(0);
  delete manifest.entries[audits[0].sourceRef];
  expect(run(rows).questions).toHaveLength(0);
});

function syntheticVrRoot() {
  const common = {
    section: 'VR',
    explanation_read: { status: 'captured', reason: '' },
    check: [] as string[],
    images: [] as unknown[],
    visuals: [] as unknown[],
  };
  return {
    passages: [{
      id: 'synthetic-passage-one',
      passage: 'A synthetic passage shared by four questions.',
      questions: Array.from({ length: 4 }, (_, i) => ({
        ...structuredClone(common),
        id: 'synthetic-vr-tfct-' + i,
        format: 'true_false_cant_tell',
        prompt_or_combined_text: 'The passage provides enough information to decide claim ' + i,
        choices: { T: 'True', F: 'False', C: "Can't Tell" },
        correct_answer: "Can't Tell",
        explanation: 'The synthetic passage does not decide the claim.',
        suggested_topics: ['T/F/CT'],
      })),
    }],
  };
}

function syntheticVrCapture(tfct = false) {
  const questions: SourceRecord[] = Array.from({ length: 4 }, (_, index) => {
    const label = tfct ? 'C' : 'B';
    const optionText = tfct ? 'Can’t Tell' : 'Green';
    const block = tfct ? 'OA. True\n0B. False\n©C. Can’t Tell' : 'OA. Red\nOB. Green\nOC. Yellow\nOD. Blue';
    return {
      id: `synthetic-capture-${index}`,
      section: 'VR',
      question_and_options: `Synthetic reading task ${index + 1}\n${block}`,
      correct_answer: label,
      correct_answer_text: optionText,
      review_answer: { status: 'verified', matched_original_label: label, review_label: label, option_text: optionText },
      explanation: 'A synthetic explanation.',
      explanation_status: 'captured',
      explanation_review: { status: 'captured', answer_status: 'verified', original_label: label, review_label: label },
    };
  });
  return { passages: [{ id: 'synthetic-group', passage: 'A synthetic reading exercise.', questions }] };
}

describe('private question import boundary', () => {
  it('rejects duplicate decisions before parsing can discard source or manifest evidence', () => {
    const candidates = [
      ['"section":"QR"', '"section":"DM"'],
      ['"entries":{}', '"entries":{"row":{"validated":true}}'],
      ['"row":{"validated":false}', '"row":{"validated":true}'],
      ['"validated":false', '"valid\\u0061ted":true'],
      ['"complete":false', '"complete":true'],
      ['"asset-01":{"mediaReviewed":true}', '"asset-01":{"mediaReviewed":false}'],
      ['"contentDigest":"one"', '"contentDigest":"two"'],
      ['"role":"source-capture"', '"role":"question"'],
      ['"a\\"b":1', '"a\\u0022b":1'],
    ];
    for (const [a, b] of candidates) {
      for (const pair of [[a, b], [b, a]]) {
        const raw = '{"rows":[{' + pair.join(', \n') + '}]}';
        expect(() => parseImportJson(raw)).toThrow(/^Duplicate key in import JSON$/);
      }
    }
    for (const raw of ['{"private-synthetic-field":}', '[1,]', 'null {}', '{"truncated": "private-synthetic-field']) {
      expect(() => parseImportJson(raw)).toThrow(/^Invalid import JSON$/);
    }
  });

  it('accepts repeated fields on separate records and ignores quoted delimiters', () => {
    const row = { text: 'escape \\ and } "validated":false, {', validated: true, 'weird\nkey': '🔵' };
    const input = { rows: [row, [row]], row, validated: false, nested: { row } };
    expect(parseImportJson(JSON.stringify(input, null, 2))).toEqual(input);
  });

  it('requires schema-2 decisions to be explicit fields in the sealed manifest', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-manifest-'));
    const output = join(directory, 'data', 'imported');
    const assets = join(output, 'assets', 'dm');
    writeFileSync(join(directory, 'capture.png'), 'synthetic reviewed bytes');
    const record = cleanRecord();
    const [audit] = auditSource([record], 'DM', directory);
    const run = (manifest: ValidationManifest) => importSource([record], 'DM', manifest, directory, assets, output);
    const good = approvedManifest(audit, 'question');
    const approval = good.entries[audit.sourceRef];
    const review = approval.assetReviews!['asset-01'];
    for (const bad of [
      Object.create(approval),
      Object.defineProperty({ ...approval }, 'validated', { value: true, enumerable: false }),
      { ...approval, section: 'QR' },
      { ...approval, complete: false },
      { ...approval, reviewedAt: { validated: false } },
      { ...approval, note: { validated: false } },
      { ...approval, assetReviews: Object.create(approval.assetReviews!) },
      { ...approval, assetReviews: { 'asset-01': Object.create(review) } },
      { ...approval, assetReviews: { 'asset-01': { ...review, validated: false } } },
      { ...approval, assetReviews: { 'asset-01': { ...review, note: { mediaReviewed: false } } } },
      { ...approval, assetReviews: { 'asset-01': { ...review, role: null } } },
    ]) {
      const bundle = run({ ...good, entries: { [audit.sourceRef]: bad } });
      expect(bundle.summary).toMatchObject({ imported: 0, excluded: 1 });
      expect(bundle.exclusions[0].reasons.length).toBeGreaterThan(0);
      expect(existsSync(assets)).toBe(false);
    }
    for (const malformed of [Object.create(good), { ...good, entries: Object.create(good.entries) },
      { ...good, validated: false }, { ...good, entries: [] }, { ...good, entries: null }]) {
      expect(() => run(malformed)).toThrow(/Validation manifest/);
    }
    expect(run(good).summary.imported).toBe(1);
  });

  it('keeps unrelated approvals and original decisions intact when a manifest row is malformed', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-manifest-'));
    const output = join(directory, 'data', 'imported');
    const inputs = ['first', 'second'].map(id => ({ ...cleanRecord(), source_ids: [id], images: [] }));
    const [first, second] = auditSource(inputs, 'DM');
    const manifest = candidateManifest([first, second], 'DM');
    manifest.entries[first.sourceRef] = { validated: true, sourceDigest: first.sourceDigest, mediaReviewed: 'false' as never };
    manifest.entries[second.sourceRef] = { validated: true, sourceDigest: second.sourceDigest, note: 'Synthetic review' };
    const original = structuredClone(manifest);
    const result = importSource(inputs, 'DM', manifest, directory, join(output, 'assets', 'dm'), output);
    expect(result.questions.map(question => question.source.ref)).toEqual([second.sourceRef]);
    expect(result.exclusions.map(entry => entry.sourceRef)).toEqual([first.sourceRef]);
    expect(manifest).toEqual(original);
  });

  it.each([true, false])('audits strictly matched legacy VR captures without inferring validation or mutating the source (TFCT %s)', tfct => {
    const root = syntheticVrCapture(tfct);
    const original = structuredClone(root);
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-vr-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assets = join(importedRoot, 'assets', 'vr');
    const audits = auditSource(root, 'VR', directory);
    expect(audits.map((entry) => entry.eligible)).toEqual([true, true, true, true]);
    const manifest = candidateManifest(audits, 'VR');
    expect(Object.values(manifest.entries).every((entry) => !entry.validated)).toBe(true);
    expect(importSource(root, 'VR', manifest, directory, assets, importedRoot).questions).toHaveLength(0);
    for (const audit of audits) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
    const bundle = importSource(root, 'VR', manifest, directory, assets, importedRoot);
    expect(bundle.questions).toHaveLength(4);
    if (tfct) expect(bundle.questions[0]).toMatchObject({ renderer: 'tfct', correct: "Can't Tell", prompt: 'Synthetic reading task 1' });
    else expect(bundle.questions[1]).toMatchObject({ renderer: 'single', correct: 'B', options: [
      { id: 'A', text: 'Red' }, { id: 'B', text: 'Green' }, { id: 'C', text: 'Yellow' }, { id: 'D', text: 'Blue' },
    ] });
    expect(JSON.stringify(bundle)).not.toContain('matched_original_label');
    expect(root).toEqual(original);
    const first = root.passages[0].questions[0];
    first.question_and_options = String(first.question_and_options).replace('OA.', '0A.');
    const changed = importSource(root, 'VR', manifest, directory, assets, importedRoot);
    expect(changed.questions).toHaveLength(0);
    expect(changed.summary.exclusionReasons).toEqual({ 'validation-digest-mismatch': 1, 'incomplete-vr-passage': 3 });
  });

  it.each([true, false])('rechecks a flattened VR capture against its original options and review (TFCT %s)', tfct => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-flat-vr-'));
    const output = join(directory, 'synthetic', 'private');
    const rows: SourceRecord[] = JSON.parse(JSON.stringify(recordsFromRoot(syntheticVrCapture(tfct))));
    const approve = (input: SourceRecord[]) => {
      const audits = auditSource(input, 'VR');
      const manifest = candidateManifest(audits, 'VR');
      for (const row of audits) manifest.entries[row.sourceRef] = { validated: true, sourceDigest: row.sourceDigest };
      return manifest;
    };
    const run = (input: SourceRecord[], approval: ValidationManifest) =>
      importSource(input, 'VR', approval, directory, join(output, 'assets', 'vr'), output);
    const original = approve(rows);
    expect(run(rows, original).questions).toHaveLength(4);
    const read = rows[0].explanation_read as SourceRecord;
    const noCapture = { ...read };
    delete noCapture.capture;
    for (const patch of [
      { explanation_read: noCapture },
      { explanation_read: { ...noCapture, label: 'A' } },
      { explanation_read: noCapture, question_and_options: 'Unrelated synthetic text\nA. Only one option' },
      { question_and_options: String(rows[0].question_and_options).split('\n').slice(0, -1).join('\n') },
      { prompt_or_combined_text: 'Unrelated synthetic prompt' },
      { choices: { ...(rows[0].choices as SourceRecord), A: 'Changed option' } },
      { explanation_read: { ...read, label: 'A' } },
      { explanation_read: { ...read, answer: { ...(read.answer as SourceRecord), validated: false } } },
      { explanation_read: { ...read, explanation: null } },
    ]) {
      const changed = [{ ...rows[0], ...patch }, ...rows.slice(1)];
      expect(candidateManifest(auditSource(changed, 'VR'), 'VR').entries).toEqual({});
      for (const approval of [original, approve(changed)]) expect(run(changed, approval).questions).toHaveLength(0);
    }
  });

  it('rejects mixed, split, duplicated and inconsistent VR passages even with fresh approvals', () => {
    const dir = mkdtempSync(join(tmpdir(), 'medentry-vr-groups-'));
    const output = join(dir, 'synthetic', 'private');
    const { passages: [passage] } = syntheticVrRoot();
    const rows = recordsFromRoot({ passages: [passage] });
    const sibling = (patch: SourceRecord) => [...rows.slice(0, 3), { ...rows[3], ...patch }];
    const nested = (patch: SourceRecord) => {
      const changed = syntheticVrRoot();
      Object.assign(changed.passages[0].questions[2], patch);
      return changed;
    };
    const single = recordsFromRoot(syntheticVrCapture())[0];
    const mixed = syntheticVrCapture();
    mixed.passages[0].questions[1] = syntheticVrCapture(true).passages[0].questions[1];
    const split = { passages: [0, 2].map(i => ({ ...passage, questions: passage.questions.slice(i, i + 2) })) };
    for (const [input, reason] of [
      [rows.slice(0, 3), 'invalid-vr-passage-size'],
      [[...rows, { ...rows[0], source_ids: ['extra'] }], 'invalid-vr-passage-size'],
      [split, 'invalid-vr-passage-size'],
      [mixed, 'mixed-vr-question-types'],
      [sibling({ ...single, group_id: rows[0].group_id, stimulus: rows[0].stimulus }), 'mixed-vr-question-types'],
      [sibling({ prompt_or_combined_text: ' ' + rows[1].prompt_or_combined_text }), 'duplicate-vr-question'],
      [sibling({ source_ids: rows[2].source_ids }), 'duplicate-source-ref'],
      [sibling({ stimulus: 'Conflicting passage.' }), 'inconsistent-passage-group'],
      [nested({ group_id: 'unrelated' }), 'inconsistent-passage-group'],
      [nested({ stimulus: 'Conflicting passage.' }), 'inconsistent-passage-group'],
      [recordsFromRoot(syntheticVrCapture()).map(row => ({ ...row, choices: { A: 'Red', B: 'Green', C: 'Yellow' } })), 'invalid-vr-choice-options'],
    ] as const) {
      const audits = auditSource(input, 'VR');
      expect(audits.some(entry => entry.reasons.includes(reason))).toBe(true);
      const manifest = candidateManifest(audits, 'VR');
      expect(manifest.entries).toEqual({});
      for (const audit of audits) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
      const result = importSource(input, 'VR', manifest, dir, join(output, 'assets', 'vr'), output);
      expect(result.questions).toHaveLength(0);
      expect(result.exclusions).toHaveLength(audits.length);
    }
  });

  it.each([true, false])('checks declared VR types before accepting either old or fresh approvals (TFCT %s)', tfct => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-vr-declarations-'));
    const output = join(directory, 'synthetic', 'private');
    const passage = syntheticVrCapture(tfct).passages[0];
    const renderer = tfct ? 'tfct' : 'single';
    const format = tfct ? 'true_false_cant_tell' : 'single_choice';
    const valid = { ...passage, section: 'VR', format, renderer,
      questions: passage.questions.map(question => ({ ...question, renderer })) };
    const neighbour = syntheticVrRoot().passages[0];
    const approve = (input: unknown) => {
      const audits = auditSource(input, 'VR');
      const manifest = candidateManifest(audits, 'VR');
      for (const audit of audits) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
      return manifest;
    };
    const run = (input: unknown, manifest: ValidationManifest) =>
      importSource(input, 'VR', manifest, directory, join(output, 'assets', 'vr'), output);
    const original = { passages: [passage, neighbour] };
    const declared = { passages: [valid, neighbour] };
    const old = approve(original);
    expect(run(original, old).questions).toHaveLength(8);
    expect(run(declared, approve(declared)).questions.slice(0, 4).map(q => q.renderer)).toEqual(Array(4).fill(renderer));
    for (const patch of [{ section: 'VR' }, { format }, { renderer }, { questions: valid.questions }]) {
      const updated = { passages: [{ ...passage, ...patch }, neighbour] };
      expect(run(updated, old).summary.exclusionReasons).toEqual({ 'validation-digest-mismatch': 4 });
    }
    for (const [changed, reason] of [
      [{ ...passage, section: 'QR' }, 'conflicting-passage-section'],
      [{ ...passage, format: tfct ? 'single_choice' : 'true_false_cant_tell' }, 'conflicting-passage-format'],
      [{ ...passage, renderer: 'yesno' }, 'conflicting-renderer'],
      [{ ...valid, questions: valid.questions.map((q, i) => i === 1 ? { ...q, __passageReview: { validated: false } } : q) }, 'inconsistent-passage-group'],
      [{ ...passage, questions: passage.questions.map((q, i) => i === 2 ? { ...q, renderer: tfct ? 'single' : 'tfct' } : q) }, 'conflicting-renderer'],
    ] as const) {
      const input = { passages: [changed, neighbour] };
      for (const source of [input, JSON.parse(JSON.stringify(recordsFromRoot(input)))]) {
        const audits = auditSource(source, 'VR');
        expect(audits.some(item => item.reasons.includes(reason))).toBe(true);
        expect(Object.keys(candidateManifest(audits, 'VR').entries)).toHaveLength(4);
        for (const manifest of [old, approve(source)]) {
          const bundle = run(source, manifest);
          expect(bundle.summary).toMatchObject({ imported: 4, excluded: 4 });
          expect(bundle.questions.map(q => q.source.ref)).toEqual(audits.slice(4).map(a => a.sourceRef));
        }
      }
    }
  });

  it.each(['DM', 'QR'] as const)('rejects contradictory renderer metadata in %s without dropping table declarations', section => {
    const single = { ...cleanRecord(), section, images: [], renderer: 'single' };
    const table = { ...single, renderer: 'table', tables: [{ location: 'question', rows: [['Label'], ['Value']] }] };
    for (const record of [single, table]) {
      expect(auditSource([record], section)[0].eligible).toBe(true);
      for (const renderer of [null, 'yesno', [], record === single ? 'table' : 'single']) {
        expect(auditSource([{ ...record, renderer }], section)[0].reasons).toContain('conflicting-renderer');
      }
    }
  });

  it('keeps five-statement answers on the Yes/No renderer even when a table is present', () => {
    const statements = Array.from({ length: 5 }, (_, i) => ({ statement: 'Synthetic condition ' + i, answer: 'Yes' }));
    const record = { ...cleanRecord(), images: [], statements, format: 'five_yes_no', correct_answer: statements.map(s => s.answer),
      choices: {}, tables: [{ location: 'question', rows: [['Label'], ['Value']] }] };
    expect(auditSource([{ ...record, renderer: 'yesno' }], 'DM')[0].eligible).toBe(true);
    expect(auditSource([{ ...record, renderer: 'table' }], 'DM')[0].reasons).toContain('conflicting-renderer');
  });

  it.each(['DM', 'QR'] as const)('rejects conflicting answer formats and whitespace-only option differences in %s', section => {
    const base = { ...cleanRecord(), section, images: [] };
    const statements = Array.from({ length: 5 }, (_, i) => ({ statement: 'Example ' + i, answer: 'No' }));
    expect(auditSource([{ ...base, statements }], section)[0].reasons).toContain('conflicting-answer-format');
    expect(auditSource([{ ...base, format: 'five_yes_no', statements }], section)[0].reasons).toContain('conflicting-answer-format');
    const duplicate = { ...base, choices: { A: 'First  option', B: 'First option' }, correct_answer: 'A' };
    expect(auditSource([duplicate], section)[0].reasons).toContain('duplicate-choice-text');
  });

  it('excludes the entire captured passage for incomplete or ambiguous OCR and review evidence', () => {
    for (const patch of [
      { correct_answer_text: 'Red' }, { correct_answer: 'A' }, { explanation_status: 'partial' },
      { explanation_review: { status: 'captured', answer_status: 'verified', original_label: 'B', review_label: 'C' } },
      { last_explanation_issue: 'Unresolved' }, { last_review_error: 'Unresolved' }, { check: ['Flagged'] },
      { question_and_options: 'Prompt\nOA. Red\nOB. Green\nOD. Blue' },
      { question_and_options: 'Prompt\nOA. Red\nOB. Green\nOC. Yellow\nOD. Blue\nother text' },
      { question_and_options: 'Prompt\nOA. _ Red\nOB. Green\nOC. Yellow\nOD. Blue' },
    ]) {
      const root = syntheticVrCapture();
      Object.assign(root.passages[0].questions[1], patch);
      expect(candidateManifest(auditSource(root, 'VR'), 'VR').entries).toEqual({});
    }
    const truncated = syntheticVrCapture();
    truncated.passages[0].questions.pop();
    expect(candidateManifest(auditSource(truncated, 'VR'), 'VR').entries).toEqual({});
  });

  it('rejects malformed or duplicate VR siblings and avoids copying media for a partly approved passage', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-vr-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assets = join(importedRoot, 'assets', 'vr');
    const root = syntheticVrRoot();
    const passage = root.passages[0];
    const malformed = { passages: [{ ...passage, questions: [...passage.questions, null] }] };
    expect(auditSource(malformed, 'VR').every((entry) => !entry.eligible)).toBe(true);
    const duplicate = { passages: [{ ...passage, questions: [...passage.questions, passage.questions[1]] }] };
    expect(auditSource(duplicate, 'VR').every((entry) => !entry.eligible)).toBe(true);
    writeFileSync(join(directory, 'capture.png'), 'Synthetic bytes');
    passage.questions[0].images.push({ path: 'capture.png' });
    const audits = auditSource(root, 'VR', directory);
    const manifest = approvedManifest(audits[0], 'question');
    manifest.section = 'VR';
    const bundle = importSource(root, 'VR', manifest, directory, assets, importedRoot);
    expect(bundle.questions).toHaveLength(0);
    expect(bundle.summary.exclusionReasons).toEqual({ 'incomplete-vr-passage': 1, 'not-explicitly-validated': 3 });
    expect(existsSync(assets)).toBe(false);
  });

  it.each([syntheticVrRoot, syntheticVrCapture])('preserves an empty or malformed withdrawal of a reviewed VR passage', build => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-vr-withdrawal-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', 'vr');
    const passage = build().passages[0];
    const manifest = candidateManifest(auditSource({ passages: [passage] }, 'VR'), 'VR');
    for (const entry of Object.values(manifest.entries)) entry.validated = true;
    const run = (passages: unknown[]) => importSource({ passages }, 'VR', manifest, directory, assets, output);
    expect(run([passage]).questions).toHaveLength(4);
    for (const questions of [[], null, undefined, {}]) {
      const withdrawn = { id: passage.id, validated: false, questions };
      for (const input of [[withdrawn, passage], [passage, withdrawn]]) {
        const before = structuredClone(input);
        const bundle = run(input);
        expect(bundle.questions).toHaveLength(0);
        expect(bundle.summary.exclusionReasons['passage-not-validated']).toBe(1);
        expect(bundle.summary.exclusionReasons['invalid-vr-passage-size']).toBe(5);
        expect(input).toEqual(before);
      }
      const unaffected = run([passage, { ...withdrawn, id: 'another-passage' }]);
      expect(unaffected.summary).toMatchObject({ imported: 4, excluded: 1 });
    }
    expect(existsSync(assets)).toBe(false);
  });

  it.each(['DM', 'QR'] as const)('accounts for malformed %s array entries while importing valid rows', section => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-wrong-type-'));
    const output = join(directory, 'synthetic', 'private');
    const input = [null, { ...cleanRecord(), section, images: [] }, 'broken row', 0, [], false];
    const before = structuredClone(input);
    const audits = auditSource(input, section);
    expect(audits).toHaveLength(input.length);
    const manifest = candidateManifest(audits, section);
    expect(Object.keys(manifest.entries)).toEqual([audits[1].sourceRef]);
    for (const entry of Object.values(manifest.entries)) entry.validated = true;
    const result = importSource(input, section, manifest, directory, join(output, 'assets', section.toLowerCase()), output);
    expect(result.summary).toMatchObject({ total: 6, imported: 1, excluded: 5, exclusionReasons: { 'malformed-source-record': 5 } });
    expect(new Set(result.exclusions.map(item => item.sourceRef)).size).toBe(5);
    const keyed = Object.fromEntries(input.map((entry, index) => ['item-' + index, entry]));
    const keyedAudit = auditSource(keyed, section);
    expect(keyedAudit).toHaveLength(6);
    expect(keyedAudit.filter(entry => entry.reasons.includes('malformed-source-record'))).toHaveLength(5);
    expect(new Set(keyedAudit.map(entry => entry.sourceRef)).size).toBe(6);
    expect(input).toEqual(before);
  });

  it('rechecks passage-level review decisions even when every VR question has an approval', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-vr-decisions-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', 'vr');
    for (const root of [syntheticVrRoot(), syntheticVrCapture()]) {
      const passage = root.passages[0];
      Object.assign(passage, { complete: true, validated: true });
      const audits = auditSource(root, 'VR');
      const manifest = candidateManifest(audits, 'VR');
      expect(importSource(root, 'VR', manifest, directory, assets, output).questions).toHaveLength(0);
      for (const audit of audits) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
      expect(importSource(root, 'VR', manifest, directory, assets, output).questions).toHaveLength(passage.questions.length);
      const removedDecision = { passages: [{ id: passage.id, passage: passage.passage, questions: passage.questions }] };
      expect(importSource(removedDecision, 'VR', manifest, directory, assets, output).summary.exclusionReasons)
        .toEqual({ 'validation-digest-mismatch': passage.questions.length });
      for (const [patch, reason] of [
        [{ complete: false }, 'passage-not-complete'],
        [{ validated: false }, 'passage-not-validated'],
        [{ validated: 'true' }, 'passage-not-validated'],
      ] as const) {
        const changed = { passages: [{ ...passage, ...patch }] };
        expect(candidateManifest(auditSource(changed, 'VR'), 'VR').entries).toEqual({});
        const bundle = importSource(changed, 'VR', manifest, directory, assets, output);
        expect(bundle.questions).toHaveLength(0);
        expect(bundle.summary.exclusionReasons[reason]).toBe(passage.questions.length);
      }
    }
  });

  it.each([syntheticVrRoot, syntheticVrCapture])('does not silently drop shared VR media or unresolved passage checks', build => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-vr-media-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', 'vr');
    const root = build();
    const audits = auditSource(root, 'VR');
    const manifest = candidateManifest(audits, 'VR');
    for (const audit of audits) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
    const clean = structuredClone(root);
    Object.assign(clean.passages[0], { tables: [], visuals: [], images: [] });
    expect(importSource(clean, 'VR', manifest, directory, assets, output).questions).toHaveLength(audits.length);
    for (const [change, reason] of [
      [{ images: [{ path: 'missing.png' }] }, 'unmapped-passage-media'],
      [{ visuals: [{ location: 'question' }] }, 'unmapped-passage-media'],
      [{ tables: [{ location: 'question', rows: [['Header'], ['Row']] }] }, 'unmapped-passage-media'],
      [{ images: 'missing.png' }, 'unmapped-passage-media'],
      [{ check: ['Unresolved'] }, 'outstanding-source-checks'],
      [{ mediaReviewed: false }, 'source-media-not-reviewed'],
    ] as const) {
      const changed = structuredClone(root);
      Object.assign(changed.passages[0], change);
      const current = auditSource(changed, 'VR');
      expect(current.map(row => row.sourceDigest)).not.toEqual(audits.map(row => row.sourceDigest));
      expect(candidateManifest(current, 'VR').entries).toEqual({});
      const result = importSource(changed, 'VR', manifest, directory, assets, output);
      expect(result.summary.exclusionReasons[reason]).toBe(audits.length);
      expect(result.questions).toHaveLength(0);
      expect(existsSync(assets)).toBe(false);
    }
  });

  it.each([
    [{ answer_status: 'pending' }, 'unverified-answer'],
    [{ explanation_status: 'pending' }, 'incomplete-explanation'],
    [{ review_answer: { status: 'partial', validated: false } }, 'source-not-validated'],
    [{ explanation_review: { status: 'partial', validated: false } }, 'source-not-validated'],
    [{ explanation_read: { status: 'partial', validated: false } }, 'source-not-validated'],
    [{ explanation_read: { status: 'pending' } }, 'incomplete-explanation'],
    [{ review_answer: { status: 'verified', images: [{ path: 'missing.png' }] } }, 'unmapped-nested-media'],
  ] as const)('binds and rejects unresolved parent VR evidence %o', (patch, reason) => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-vr-review-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', 'vr');
    for (const root of [syntheticVrCapture(), syntheticVrRoot()]) {
      const original = auditSource(root, 'VR');
      const changed = structuredClone(root);
      Object.assign(changed.passages[0], patch);
      const audits = auditSource(changed, 'VR');
      expect(audits.every((row, index) => row.sourceDigest !== original[index].sourceDigest)).toBe(true);
      expect(candidateManifest(audits, 'VR').entries).toEqual({});
      for (const source of [original, audits]) {
        const manifest = candidateManifest(source, 'VR');
        for (const audit of source) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
        const result = importSource(changed, 'VR', manifest, directory, assets, output);
        expect(result.summary.exclusionReasons[reason]).toBe(audits.length);
        expect(result.questions).toHaveLength(0);
        expect(existsSync(assets)).toBe(false);
      }
    }
  });

  it.each([true, false])('rejects a splice of separately approved VR captures for the same passage (TFCT %s)', tfct => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-vr-roster-'));
    const output = join(directory, 'synthetic', 'private');
    const first = syntheticVrCapture(tfct);
    const second = syntheticVrCapture(tfct);
    for (const row of second.passages[0].questions) {
      row.id = 'alternate-' + row.id;
      row.question_and_options = 'Alternate ' + row.question_and_options;
    }
    const manifest: ValidationManifest = { schemaVersion: 2, section: 'VR', entries: {} };
    const run = (rows: SourceRecord[]) => importSource(rows, 'VR', manifest, directory, join(output, 'assets', 'vr'), output);
    for (const source of [first, second]) {
      for (const { sourceRef, sourceDigest } of auditSource(source, 'VR')) {
        manifest.entries[sourceRef] = { sourceDigest, validated: true };
      }
      expect(run(recordsFromRoot(source).reverse()).questions).toHaveLength(4);
    }
    // Flattened rows can carry stale membership from both exports.
    const splice = [...recordsFromRoot(first).slice(0, 2), ...recordsFromRoot(second).slice(2)];
    expect(auditSource(splice, 'VR').every(row => row.eligible)).toBe(true);
    expect(run(splice).summary).toMatchObject({ imported: 0, excluded: 4, exclusionReasons: { 'validation-digest-mismatch': 4 } });
  });

  it('keeps normalized VR approvals bound to the reviewed siblings across export formats', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-vr-members-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', 'vr');
    const root = syntheticVrRoot();
    const records = recordsFromRoot(root);
    const original = structuredClone(root);
    const audits = auditSource(root, 'VR');
    const manifest = candidateManifest(audits, 'VR');
    for (const audit of audits) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
    const reimport = (input: unknown) => importSource(input, 'VR', manifest, directory, assets, output);
    expect(reimport([...records].reverse()).questions).toHaveLength(4);
    const conflict = [{ ...records[0], question_and_options: 'Unrelated synthetic text\nA. Only one option' }, ...records.slice(1)];
    expect(reimport(conflict).questions).toHaveLength(0);
    expect(candidateManifest(auditSource(conflict, 'VR'), 'VR').entries).toEqual({});
    const truncated = structuredClone(root);
    truncated.passages[0].questions.pop();
    for (const input of [truncated, [records[0]], { row: records[0] }]) {
      const bundle = reimport(input);
      expect(bundle.questions).toHaveLength(0);
      expect(bundle.summary.exclusionReasons).toEqual({ 'invalid-vr-passage-size': recordsFromRoot(input).length });
      expect(auditSource(input, 'VR')[0].sourceDigest).not.toBe(audits[0].sourceDigest);
    }
    expect(root).toEqual(original);
    const second = structuredClone(root.passages[0]);
    second.id += '-second';
    for (const question of second.questions) question.id += '-second';
    const both = { passages: [...root.passages, second] };
    for (const audit of auditSource(both, 'VR')) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
    const paired = reimport({ passages: [...truncated.passages, second] });
    expect(paired.summary).toMatchObject({ imported: 4, excluded: 3, exclusionReasons: { 'invalid-vr-passage-size': 3 } });
    expect(paired.questions.map(question => question.groupId)).toEqual(recordsFromRoot({ passages: [second] }).map(row => row.group_id));
  });

  it('requires a literal true at both record and asset review gates', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assets = join(importedRoot, 'assets', 'dm');
    writeFileSync(join(directory, 'capture.png'), 'Synthetic bytes');
    const audit = auditSource([cleanRecord()], 'DM', directory)[0];
    for (const misleading of ['false', 'true', 1, {}]) {
      const manifest = approvedManifest(audit, 'question');
      manifest.entries[audit.sourceRef].mediaReviewed = misleading as never;
      const bundle = importSource([cleanRecord()], 'DM', manifest, directory, assets, importedRoot);
      expect(bundle.summary.exclusionReasons).toEqual({ 'question-media-not-validated': 1 });
      expect(existsSync(assets)).toBe(false);
    }
  });

  it('prevents negative or conflicting source evidence from reusing an approved DM record and asset', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assets = join(importedRoot, 'assets', 'dm');
    writeFileSync(join(directory, 'capture.png'), 'Synthetic bytes');
    const record = { ...cleanRecord(), correct_answer: 'B' };
    const original = auditSource([record], 'DM', directory)[0];
    const manifest = approvedManifest(original, 'question');
    for (const [patch, reason] of [
      [{ complete: false }, 'source-not-complete'],
      [{ validated: false }, 'source-not-validated'],
      [{ validated: 'true' }, 'source-not-validated'],
      [{ answer_status: ' Unverified ' }, 'unverified-answer'],
      [{ explanation_status: ' PARTIAL ' }, 'incomplete-explanation'],
      [{ explanation_read: { status: 'captured', answer_status: 'pending' } }, 'unverified-answer'],
      [{ last_review_error: 'Unresolved' }, 'outstanding-source-checks'],
      [{ check_answer_match: true }, 'outstanding-source-checks'],
      [{ option_order_changed: true }, 'outstanding-source-checks'],
      [{ correct_answer_text: 'Alpha' }, 'conflicting-answer-text'],
      [{ review_answer: { status: 'verified', option_text: 'Alpha' } }, 'conflicting-answer-text'],
      [{ explanation_review: { status: 'captured', answer_status: 'verified', option_text: 'Alpha' } }, 'conflicting-answer-text'],
      [{ explanation_read: { status: 'captured', review_label: 'A' } }, 'conflicting-answer-label'],
      [{ review_answer: { status: 'verified', review_label: '' } }, 'conflicting-answer-label'],
      [{ explanation_review: { status: 'captured', answer_status: 'verified', original_label: 'A' } }, 'conflicting-answer-label'],
      [{ explanation_review: { status: 'captured', answer_status: 'verified', option_order_changed: true } }, 'outstanding-source-checks'],
    ] as const) {
      const changed = [{ ...record, ...patch }];
      const audit = auditSource(changed, 'DM', directory)[0];
      expect(audit.sourceRef).toBe(original.sourceRef);
      expect(audit.sourceDigest).not.toBe(original.sourceDigest);
      expect(audit.reasons).toContain(reason);
      expect(candidateManifest([audit], 'DM').entries).toEqual({});
      const bundle = importSource(changed, 'DM', manifest, directory, assets, importedRoot);
      expect(bundle.questions).toHaveLength(0);
      expect(bundle.summary.exclusionReasons[reason]).toBe(1);
      expect(existsSync(assets)).toBe(false);
    }
  });

  it.each(['DM', 'QR'] as const)('binds %s explanation provenance and keeps unsupported explanations out of scored practice', section => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-origin-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', section.toLowerCase());
    writeFileSync(join(directory, 'capture.png'), 'Synthetic bytes');
    const base = { ...cleanRecord(), section };
    const approve = (record: SourceRecord) => {
      const [audit] = auditSource([record], section, directory);
      const manifest = approvedManifest(audit, 'question');
      manifest.section = section;
      return manifest;
    };
    const run = (record: SourceRecord, manifest: ValidationManifest) =>
      importSource([record], section, manifest, directory, assets, output).summary;
    const official = { ...base, explanation_source: 'official' };
    const review = { ...base, explanation_source: 'review' };
    const approval = approve(official);
    for (const next of [base, review]) {
      expect(run(next, approval).exclusionReasons).toEqual({ 'validation-digest-mismatch': 1 });
    }
    for (const explanation_source of ['generated', 'pending', '', null, ['review']]) {
      const changed = { ...base, explanation_source };
      expect(run(changed, approval).exclusionReasons).toEqual({ 'validation-digest-mismatch': 1 });
      expect(run(changed, approve(changed)).exclusionReasons).toEqual({ 'unsupported-explanation-source': 1 });
    }
    expect(existsSync(assets)).toBe(false);
    for (const row of [official, review, base]) expect(run(row, approve(row)).imported).toBe(1);
  });

  it('excludes nested unsupported explanation sources before flattening the evidence', () => {
    const root = syntheticVrRoot();
    Object.assign(root.passages[0], { explanation_source: 'generated' });
    const rows = auditSource(root, 'VR');
    expect(rows.every(row => row.reasons.includes('unsupported-explanation-source'))).toBe(true);
    const record = { ...cleanRecord(), images: [], format: 'five_yes_no', choices: {}, correct_answer: null,
      explanation_source: 'review', statements: Array.from({ length: 5 }, (_, i) => ({
        statement: 'Synthetic ' + i, answer: 'Yes', explanation: 'Test', explanation_source: i ? 'review' : 'generated',
      })) };
    expect(auditSource([record], 'DM')[0].reasons).toContain('unsupported-explanation-source');
  });

  it('binds positive QR evidence to the digest without treating it as a validation manifest', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assets = join(importedRoot, 'assets', 'qr');
    const record = {
      ...cleanRecord(), section: 'QR', images: [], complete: true, validated: true,
      answer_status: 'verified', explanation_status: 'captured', correct_answer_text: 'Beta',
    };
    const audit = auditSource([record], 'QR')[0];
    expect(audit.eligible).toBe(true);
    const manifest = candidateManifest([audit], 'QR');
    expect(manifest.entries[audit.sourceRef].validated).toBe(false);
    expect(importSource([record], 'QR', manifest, directory, assets, importedRoot).summary.exclusionReasons)
      .toEqual({ 'not-explicitly-validated': 1 });
    manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
    expect(importSource([record], 'QR', manifest, directory, assets, importedRoot).questions[0].correct).toBe('B');
    const withoutEvidence = { ...cleanRecord(), section: 'QR', images: [] };
    expect(importSource([withoutEvidence], 'QR', manifest, directory, assets, importedRoot).summary.exclusionReasons)
      .toEqual({ 'validation-digest-mismatch': 1 });
  });

  it('excludes a whole normalized VR passage if one member loses approval or contradicts its TFCT answer', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-vr-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assets = join(importedRoot, 'assets', 'vr');
    const root = syntheticVrRoot();
    Object.assign(root.passages[0].questions[1], { correct_answer_text: 'Can’t Tell', validated: true });
    const audits = auditSource(root, 'VR');
    const manifest = candidateManifest(audits, 'VR');
    for (const audit of audits) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
    expect(importSource(root, 'VR', manifest, directory, assets, importedRoot).questions).toHaveLength(4);
    for (const [patch, reason] of [
      [{ validated: false }, 'source-not-validated'],
      [{ correct_answer_text: 'False' }, 'conflicting-answer-text'],
      [{ review_answer: { status: 'pending' } }, 'unverified-answer'],
    ] as const) {
      const changed = structuredClone(root);
      Object.assign(changed.passages[0].questions[1], patch);
      expect(candidateManifest(auditSource(changed, 'VR'), 'VR').entries).toEqual({});
      const bundle = importSource(changed, 'VR', manifest, directory, assets, importedRoot);
      expect(bundle.questions).toHaveLength(0);
      expect(bundle.summary.exclusionReasons).toEqual({ [reason]: 1, 'incomplete-vr-passage': 3 });
    }
  });

  it('excludes blank options, indistinguishable choices and malformed extra statements before normalization', () => {
    for (const choices of [
      ['Alpha', '', 'Beta'], { A: 'Alpha', B: 'Beta', C: null },
      { ' ': 'Alpha', B: 'Beta' }, { A: 'Alpha', B: 'Beta', ' B ': 'Other' },
      { A: 'Alpha', B: 'Beta', C: 'Alpha' },
    ]) {
      const audit = auditSource([{ ...cleanRecord(), choices, images: [] }], 'DM')[0];
      expect(audit.eligible).toBe(false);
      expect(audit.reasons.join(',')).toMatch(/malformed-choice|duplicate-choice-text/);
    }
    const statements = Array.from({ length: 5 }, (_, index) => ({ statement: `S${index}`, answer: 'Yes' }));
    const record = { ...cleanRecord(), format: 'five_yes_no', images: [], choices: {}, statements: [...statements, null] };
    expect(auditSource([record], 'DM')[0].reasons).toContain('incomplete-five-statement-answer');
  });

  it('compares line-break hints without changing visible units, punctuation or embedded joiners', () => {
    expect(displayText(' \u200b\u200d\ufe0f\u2060 ')).toBe('');
    expect(displayText(' A\u200b\u0301\u2060   mL! ')).toBe('Á mL!');
    for (const text of ['10 µL', '−2.3%', 'می\u200cرود', '👩\u200d⚕\ufe0f']) expect(displayText(text)).toBe(text);
  });

  it('rejects invisible control-only prompts and repeated labels while retaining whitespace separators', () => {
    const base = { ...cleanRecord(), images: [] };
    for (const mark of ['\u00ad', '\u200e', '\u200f', '\u061c', '\u2066', '\u202e', '\u0007', '\u007f', '\u009f']) {
      const duplicate = { ...base, choices: ['Alpha', 'Beta', 'Al' + mark + 'pha'] };
      const sameId = { ...base, choices: { A: 'Alpha', B: 'Beta', ['A' + mark]: 'Gamma' } };
      expect(auditSource([duplicate], 'DM')[0].reasons).toContain('duplicate-choice-text');
      expect(auditSource([sameId], 'DM')[0].reasons).toContain('duplicate-choice-id');
      expect(auditSource([{ ...base, prompt_or_combined_text: mark }], 'DM')[0].reasons).toContain('missing-prompt');
    }
    for (const space of ['\t', '\r\n', '\u0085']) {
      const separated = 'A' + space + 'B';
      expect(displayText(separated)).toBe('A B');
      expect(auditSource([{ ...base, choices: ['AB', 'Beta', separated] }], 'DM')[0].eligible).toBe(true);
    }
  });

  it.each(['DM', 'QR'] as const)('rejects invisible %s text and indistinguishable options even with fresh approval', section => {
    const directory = mkdtempSync(join(tmpdir(), 'synthetic-display-'));
    const output = join(directory, 'synthetic', 'private');
    const base = { ...cleanRecord(), section, images: [] };
    for (const [patch, reason] of [
      [{ choices: ['Alpha', 'Beta', 'Al\u200bpha'] }, 'duplicate-choice-text'],
      [{ choices: { A: 'Alpha', B: 'Beta', C: 'Be\u2060ta' } }, 'duplicate-choice-text'],
      [{ choices: ['Alpha', 'Beta', '\u200b'] }, 'malformed-choice'],
      [{ choices: { A: 'Alpha', B: 'Beta', 'A\u200b': 'Gamma' } }, 'duplicate-choice-id'],
      [{ choices: { A: 'Alpha', B: 'Beta', '\u200b': 'Gamma' } }, 'malformed-choice'],
      [{ prompt_or_combined_text: ' \u2060\n\u200b' }, 'missing-prompt'],
      [{ explanation: '\u200b' }, 'missing-captured-explanation'],
      [{ suggested_topics: ['\u200b'] }, 'malformed-category'],
      [{ stimulus: '\u2060' }, 'malformed-stimulus'],
      [{ tables: [{ location: 'question', rows: [['Measure'], ['\u200b']] }] }, 'incomplete-question-table'],
    ] as const) {
      const row = { ...base, ...patch };
      const [audit] = auditSource([row], section);
      expect(audit.reasons).toContain(reason);
      expect(candidateManifest([audit], section).entries).toEqual({});
      const manifest: ValidationManifest = { schemaVersion: 2, section, entries: {
        [audit.sourceRef]: { validated: true, sourceDigest: audit.sourceDigest, assetReviews: {}, mediaReviewed: true },
      } };
      const bundle = importSource([row], section, manifest, directory, join(output, 'assets', section.toLowerCase()), output);
      expect(bundle.questions).toHaveLength(0);
      expect(bundle.summary.exclusionReasons[reason]).toBe(1);
    }
    expect(auditSource([{ ...base, choices: ['Al\u200bpha', 'Beta'] }], section)[0].eligible).toBe(true);
    expect(auditSource([{ ...base, suggested_topics: ['  '], stimulus: '' }], section)[0].eligible).toBe(true);
  });

  it('rejects invisible VR passage text and blank or visually repeated DM statements', () => {
    const vr = syntheticVrRoot();
    vr.passages[0].passage = '\u200b';
    expect(auditSource(vr, 'VR').every(row => !row.eligible && row.reasons.includes('missing-vr-stimulus'))).toBe(true);
    const statements = Array.from({ length: 5 }, (_, i) => ({ statement: 'Claim ' + i, answer: 'Yes' }));
    const row = { ...cleanRecord(), images: [], format: 'five_yes_no', choices: {}, correct_answer: null, statements };
    expect(auditSource([row], 'DM')[0].eligible).toBe(true);
    Object.assign(statements[1], { explanation: '\u200b' });
    expect(auditSource([row], 'DM')[0].reasons).toContain('malformed-statement-explanation');
    Object.assign(statements[1], { explanation: '' });
    expect(auditSource([row], 'DM')[0].eligible).toBe(true);
    statements[1].statement = 'Claim \u200b0';
    expect(auditSource([row], 'DM')[0].reasons).toContain('duplicate-statement-text');
    statements[1].statement = '\u2060';
    expect(auditSource([row], 'DM')[0].reasons).toContain('incomplete-five-statement-answer');
  });

  it('imports synthetic VR passage groups and TFCT answers without exposing raw passage ids', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-vr-'));
    const importedRoot = join(directory, 'data', 'imported');
    const root = syntheticVrRoot();
    const records = recordsFromRoot(root);
    expect(records).toHaveLength(4);
    expect(records[0].group_id).toMatch(/^vrg-[a-f0-9]{24}$/);
    expect(records[1].group_id).toBe(records[0].group_id);
    expect(String(records[0].group_id)).not.toContain('synthetic-passage-one');

    const reordered = structuredClone(root);
    reordered.passages[0].questions.reverse();
    expect(recordsFromRoot(reordered).map((record) => record.group_id)).toEqual(Array(4).fill(records[0].group_id));

    const audits = auditSource(root, 'VR', directory);
    expect(audits.map((audit) => audit.eligible)).toEqual([true, true, true, true]);
    const manifest = candidateManifest(audits, 'VR');
    for (const audit of audits) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
    const bundle = importSource(root, 'VR', manifest, directory, join(importedRoot, 'assets', 'vr'), importedRoot);
    expect(bundle.summary).toMatchObject({ imported: 4, excluded: 0 });
    expect(bundle.questions.map((question) => question.groupId)).toEqual(Array(4).fill(records[0].group_id));
    expect(bundle.questions.every(item => item.renderer === 'tfct')).toBe(true);
    expect(bundle.questions[1]).toMatchObject({
      renderer: 'tfct',
      correct: "Can't Tell",
      options: [
        { id: 'True', text: 'True' },
        { id: 'False', text: 'False' },
        { id: "Can't Tell", text: "Can't Tell" },
      ],
    });
  });

  it('fails closed on invalid TFCT values and conflicting synthetic passage groups', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-vr-'));
    const invalidAnswer = syntheticVrRoot();
    invalidAnswer.passages[0].questions[1].correct_answer = 'Maybe';
    expect(auditSource(invalidAnswer, 'VR', directory)[1].reasons).toContain('invalid-tfct-answer');

    const invalidOptions = syntheticVrRoot();
    Object.assign(invalidOptions.passages[0].questions[1], { choices: { T: 'True', F: 'False', U: 'Unknown' } });
    expect(auditSource(invalidOptions, 'VR', directory)[1].reasons).toContain('invalid-tfct-options');

    const conflict = syntheticVrRoot();
    conflict.passages.push({
      ...structuredClone(conflict.passages[0]),
      passage: 'A different passage incorrectly sharing the same stable id.',
      questions: [{ ...structuredClone(conflict.passages[0].questions[0]), id: 'synthetic-vr-conflict' }],
    });
    const conflictAudits = auditSource(conflict, 'VR', directory);
    expect(conflictAudits).toHaveLength(5);
    expect(conflictAudits.every((audit) => audit.reasons.includes('inconsistent-passage-group'))).toBe(true);
    expect(conflictAudits.every((audit) => !audit.eligible)).toBe(true);

    const wrongSection = { ...cleanRecord(), format: 'true_false_cant_tell', correct_answer: 'True', choices: { T: 'True', F: 'False', C: "Can't Tell" } };
    expect(auditSource([wrongSection], 'DM', directory)[0].reasons).toContain('section-format-mismatch');
  });

  it('audits candidates but never marks them validated automatically', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const incomplete = { ...cleanRecord(), source_ids: ['synthetic-record-2'], explanation: null, explanation_read: { status: 'partial' } };
    const records = auditSource([cleanRecord(), incomplete], 'DM', directory);
    expect(records.map((record) => record.eligible)).toEqual([true, false]);
    expect(records[1].reasons).toContain('missing-captured-explanation');
    const manifest = candidateManifest(records, 'DM');
    expect(Object.values(manifest.entries)).toHaveLength(1);
    expect(Object.values(manifest.entries)[0]).toMatchObject({
      validated: false,
      mediaReviewed: false,
      assetReviews: {
        'asset-01': { sourcePath: 'capture.png', contentDigest: expect.stringMatching(/^[a-f0-9]{64}$/), mediaReviewed: false, role: 'source-capture' },
      },
    });
  });

  it('imports only an explicitly validated, digest-matched record and copies its local asset', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assetOutput = join(importedRoot, 'assets', 'dm');
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const root = [cleanRecord(), { ...cleanRecord(), source_ids: ['synthetic-record-2'], check: ['Synthetic unresolved issue'] }];
    const audit = auditSource(root, 'DM', directory);
    const manifest = candidateManifest(audit, 'DM') as ValidationManifest;
    const eligible = audit.find((record) => record.eligible)!;
    manifest.entries[eligible.sourceRef] = {
      validated: true,
      sourceDigest: eligible.sourceDigest,
      reviewedAt: '2026-01-01T00:00:00Z',
      mediaReviewed: true,
      assetReviews: {
        'asset-01': { sourcePath: 'capture.png', contentDigest: eligible.assets[0].contentDigest, mediaReviewed: true, role: 'source-capture' },
      },
    };
    const bundle = importSource(root, 'DM', manifest, directory, assetOutput, importedRoot);
    expect(bundle.summary).toMatchObject({ total: 2, imported: 1, excluded: 1 });
    expect(bundle.questions[0]).toMatchObject({ section: 'DM', renderer: 'single', correct: 'B' });
    expect(bundle.questions[0].assets[0].role).toBe('source-capture');
    expect(bundle.questions[0].assets[0].contentDigest).toBe(eligible.assets[0].contentDigest);
    expect(bundle.questions[0].assets[0].path).toMatch(/^assets\/dm\/[a-z0-9-]+-[a-f0-9]{64}\.png$/);
    expect(readFileSync(join(importedRoot, bundle.questions[0].assets[0].path), 'utf8')).toBe('synthetic image bytes');
  });

  it('rejects an asset whose bytes change after the media review', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    const record = cleanRecord();
    writeFileSync(join(directory, 'capture.png'), 'reviewed synthetic bytes');
    const audit = auditSource([record], 'DM', directory)[0];
    const manifest = approvedManifest(audit, 'question');
    writeFileSync(join(directory, 'capture.png'), 'changed after review');

    const bundle = importSource([record], 'DM', manifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions).toHaveLength(0);
    expect(bundle.summary.exclusionReasons['asset-content-digest-mismatch']).toBe(1);
  });

  it('uses one stable content-addressed path for the same approved bytes', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assetOutput = join(importedRoot, 'assets', 'dm');
    const record = cleanRecord();
    writeFileSync(join(directory, 'capture.png'), 'stable synthetic bytes');
    const audit = auditSource([record], 'DM', directory)[0];
    const manifest = approvedManifest(audit, 'question');

    const first = importSource([record], 'DM', manifest, directory, assetOutput, importedRoot);
    const second = importSource([record], 'DM', manifest, directory, assetOutput, importedRoot);
    expect(second.questions[0].assets[0].path).toBe(first.questions[0].assets[0].path);
    expect(second.questions[0].assets[0].contentDigest).toBe(first.questions[0].assets[0].contentDigest);
    expect(first.questions[0].assets[0].path).toContain(audit.assets[0].contentDigest);
  });

  it('assigns changed re-approved bytes a new content-addressed path', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assetOutput = join(importedRoot, 'assets', 'dm');
    const record = cleanRecord();
    writeFileSync(join(directory, 'capture.png'), 'first approved revision');
    const firstAudit = auditSource([record], 'DM', directory)[0];
    const first = importSource([record], 'DM', approvedManifest(firstAudit), directory, assetOutput, importedRoot);

    writeFileSync(join(directory, 'capture.png'), 'second approved revision');
    const secondAudit = auditSource([record], 'DM', directory)[0];
    const second = importSource([record], 'DM', approvedManifest(secondAudit), directory, assetOutput, importedRoot);
    expect(second.questions[0].assets[0].path).not.toBe(first.questions[0].assets[0].path);
    expect(second.questions[0].assets[0].path).toContain(secondAudit.assets[0].contentDigest);
  });

  it('keeps historical reviewed media beside a later approved revision', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assetOutput = join(importedRoot, 'assets', 'dm');
    const record = cleanRecord();
    writeFileSync(join(directory, 'capture.png'), 'historical approved revision');
    const historicalAudit = auditSource([record], 'DM', directory)[0];
    const historical = importSource([record], 'DM', approvedManifest(historicalAudit), directory, assetOutput, importedRoot);
    const historicalPath = historical.questions[0].assets[0].path;

    writeFileSync(join(directory, 'capture.png'), 'current approved revision');
    const currentAudit = auditSource([record], 'DM', directory)[0];
    const current = importSource([record], 'DM', approvedManifest(currentAudit), directory, assetOutput, importedRoot);
    const currentPath = current.questions[0].assets[0].path;

    expect(readFileSync(join(importedRoot, historicalPath), 'utf8')).toBe('historical approved revision');
    expect(readFileSync(join(importedRoot, currentPath), 'utf8')).toBe('current approved revision');
    expect(currentPath).not.toBe(historicalPath);
  });

  it('rejects validation when substantive source content changes', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const original = cleanRecord();
    const audit = auditSource([original], 'DM', directory)[0];
    const manifest: ValidationManifest = {
      schemaVersion: 2,
      section: 'DM',
      entries: { [audit.sourceRef]: {
        validated: true,
        sourceDigest: audit.sourceDigest,
        mediaReviewed: true,
        assetReviews: { 'asset-01': { sourcePath: 'capture.png', contentDigest: audit.assets[0].contentDigest, mediaReviewed: true, role: 'source-capture' } },
      } },
    };
    const changed = { ...original, prompt_or_combined_text: 'A changed synthetic prompt.' };
    const importedRoot = join(directory, 'data', 'imported');
    const bundle = importSource([changed], 'DM', manifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions).toHaveLength(0);
    expect(bundle.summary.exclusionReasons['validation-digest-mismatch']).toBe(1);
    expect(bundle.exclusions[0]).toMatchObject({ sourceRef: audit.sourceRef, reasons: ['validation-digest-mismatch'] });
  });

  it('binds imported category metadata to the validation digest', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const original = cleanRecord();
    const audit = auditSource([original], 'DM', directory)[0];
    const manifest: ValidationManifest = {
      schemaVersion: 2,
      section: 'DM',
      entries: { [audit.sourceRef]: {
        validated: true,
        sourceDigest: audit.sourceDigest,
        mediaReviewed: true,
        assetReviews: { 'asset-01': { sourcePath: 'capture.png', contentDigest: audit.assets[0].contentDigest, mediaReviewed: true, role: 'source-capture' } },
      } },
    };
    const changed = { ...original, suggested_topics: ['Changed synthetic category'] };
    const importedRoot = join(directory, 'data', 'imported');
    const bundle = importSource([changed], 'DM', manifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions).toHaveLength(0);
    expect(bundle.summary.exclusionReasons['validation-digest-mismatch']).toBe(1);
  });

  it('requires a separate media review before copying any source capture', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const record = cleanRecord();
    const audit = auditSource([record], 'DM', directory)[0];
    const manifest: ValidationManifest = {
      schemaVersion: 2,
      section: 'DM',
      entries: { [audit.sourceRef]: { validated: true, sourceDigest: audit.sourceDigest } },
    };
    const importedRoot = join(directory, 'data', 'imported');
    const bundle = importSource([record], 'DM', manifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions).toHaveLength(0);
    expect(bundle.summary.exclusionReasons['question-media-not-validated']).toBe(1);
  });

  it('requires every copied asset to have its own media review', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const record = cleanRecord();
    const audit = auditSource([record], 'DM', directory)[0];
    const manifest: ValidationManifest = {
      schemaVersion: 2,
      section: 'DM',
      entries: { [audit.sourceRef]: {
        validated: true,
        sourceDigest: audit.sourceDigest,
        mediaReviewed: true,
        assetReviews: { 'asset-01': { sourcePath: 'capture.png', contentDigest: audit.assets[0].contentDigest, mediaReviewed: false, role: 'source-capture' } },
      } },
    };
    const importedRoot = join(directory, 'data', 'imported');
    const bundle = importSource([record], 'DM', manifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions).toHaveLength(0);
    expect(bundle.summary.exclusionReasons['asset-media-not-validated']).toBe(1);
  });

  it('defaults reviewed assets to source-capture without inferring a role from source metadata', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const record = {
      ...cleanRecord(),
      images: [{ path: 'capture.png', view: 'question' }],
    };
    const audit = auditSource([record], 'DM', directory)[0];
    const manifest: ValidationManifest = {
      schemaVersion: 2,
      section: 'DM',
      entries: { [audit.sourceRef]: {
        validated: true,
        sourceDigest: audit.sourceDigest,
        mediaReviewed: true,
        assetReviews: { 'asset-01': { sourcePath: 'capture.png', contentDigest: audit.assets[0].contentDigest, mediaReviewed: true } },
      } },
    };
    const importedRoot = join(directory, 'data', 'imported');
    const bundle = importSource([record], 'DM', manifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions[0].assets).toMatchObject([{ role: 'source-capture', view: 'question' }]);
  });

  it.each([
    ['stem-capture', 'question'],
    ['source-capture', 'explanation'],
    ['Review Screenshot', 'question'],
    ['explanation diagram', 'question'],
    ['question diagram', 'explanation'],
    ['explanation', 'question'],
    ['stem cap\u200bture', 'question'],
    ['review screen\u00adshot', 'explanation'],
    ['stem\u200bcapture', 'explanation'],
    ['Expl\u200danation diagram', 'question'],
    ['que\u200cstion diagram', 'explanation'],
    ['explan\u2066ation diagram', 'question'],
    ['que\ufe0fstion', 'explanation'],
    ['Ques\u0007tion_diagram', 'explanation'],
    ['explanation\u200bdiagram', 'question'],
    ['stem\u200bcap\u200bture', 'question'],
    ['expla\u200bnation\u200bdiagram', 'question'],
    ['review\u200bscree\u00adnshot', 'question'],
    ['scree\u001b[31mnshot', 'question'],
    ['ques\u001b[0mtion diagram', 'explanation'],
    ['expla\u009b0mnation diagram', 'question'],
    ['scree\u001bnshot', 'question'],
    ['scree\u009bnshot', 'explanation'],
  ] as const)('rejects a manifest displaying %s as %s before copying any bytes', (view, role) => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-asset-view-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', 'dm');
    writeFileSync(join(directory, 'capture.png'), 'synthetic image');
    const record = { ...cleanRecord(), images: [{ path: 'capture.png', view }] };
    const audit = auditSource([record], 'DM', directory)[0];
    const run = (choice: 'question' | 'explanation' | 'source-capture') =>
      importSource([record], 'DM', approvedManifest(audit, choice), directory, assets, output);
    const rejected = run(role);
    expect(rejected.questions).toHaveLength(0);
    expect(rejected.summary.exclusionReasons).toEqual({ 'conflicting-asset-role': 1 });
    expect(existsSync(assets)).toBe(false);
    expect(run('source-capture').questions[0].assets[0]).toMatchObject({ role: 'source-capture', view });
    if (view.endsWith(' diagram')) {
      const matching = role === 'question' ? 'explanation' : 'question';
      expect(run(matching).questions[0].assets[0]).toMatchObject({ role: matching, view });
    }
  });

  it('handles repeated hidden marks inside and between view keywords without matching unrelated labels', () => {
    const marks = '\u00ad\u200d\u200b\ufe0f'.repeat(2048);
    const view = 'que' + marks + 'stion' + marks + 'diag' + marks + 'ram';
    expect(conflictsWithView(view, 'explanation')).toBe(true);
    expect(conflictsWithView(view, 'question')).toBe(false);
    expect(conflictsWithView('review' + marks + 'screen' + marks + 'shot', 'question')).toBe(true);
    for (const neutral of ['questiondiagram', 'recap' + marks + 'ture', 'scree' + marks + 'nshots', view + ' preview']) {
      expect(conflictsWithView(neutral, 'explanation')).toBe(false);
    }
  });

  it('preserves an explicitly reviewed neutral view without inferring a role from its label', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-neutral-view-'));
    const output = join(directory, 'synthetic', 'private');
    writeFileSync(join(directory, 'capture.png'), 'synthetic image');
    const view = 'custom\u200dpanel';
    const record = { ...cleanRecord(), images: [{ path: 'capture.png', view }] };
    const [audit] = auditSource([record], 'DM', directory);
    const pending = candidateManifest([audit], 'DM');
    expect(pending.entries[audit.sourceRef].assetReviews?.['asset-01'].role).toBe('source-capture');
    for (const role of ['question', 'explanation'] as const) {
      const manifest = approvedManifest(audit, role);
      const bundle = importSource([record], 'DM', manifest, directory, join(output, 'assets', 'dm'), output);
      expect(bundle.questions[0].assets[0]).toMatchObject({ role, view });
    }
  });

  it.each(['DM', 'QR'] as const)('keeps malformed %s view labels out of candidate and approved media', section => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-view-label-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', section.toLowerCase());
    writeFileSync(join(directory, 'capture.png'), 'synthetic labelled evidence');
    for (const view of [['stem-capture'], { label: 'explanation diagram' }, null, false, 123]) {
      const record = { ...cleanRecord(), section, images: [{ path: 'capture.png', view }] };
      const [audit] = auditSource([record], section, directory);
      const approval = { ...approvedManifest(audit, 'question'), section };
      const bundle = importSource([record], section, approval, directory, assets, output);
      expect(bundle.summary.exclusionReasons).toEqual({ 'malformed-image-reference': 1 });
      expect(candidateManifest([audit], section).entries).toEqual({});
      expect(existsSync(assets)).toBe(false);
    }
  });

  it.each(['DM', 'QR'] as const)('prevents an alias from displaying the same %s capture or solution as a question', section => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-image-alias-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', section.toLowerCase());
    writeFileSync(join(directory, 'capture.png'), 'synthetic evidence');
    writeFileSync(join(directory, 'copy.png'), 'synthetic evidence');
    function run(role: 'source-capture' | 'explanation' | 'question', reverse = false) {
      const images = [
        { path: 'capture.png', view: role === 'source-capture' ? 'stem-capture' : role + ' diagram' },
        { path: 'copy.png' },
      ];
      const record = { ...cleanRecord(), section, images: reverse ? images.reverse() : images };
      const [audit] = auditSource([record], section, directory);
      const approval = { ...approvedManifest(audit), section };
      approval.entries[audit.sourceRef].assetReviews = Object.fromEntries(audit.assets.map(asset => [
        asset.reviewKey, { sourcePath: asset.sourcePath, contentDigest: asset.contentDigest, mediaReviewed: true,
          role: asset.sourcePath === 'capture.png' ? role : 'question' as const },
      ]));
      return importSource([record], section, approval, directory, assets, output);
    }
    for (const role of ['source-capture', 'explanation'] as const) {
      for (const reverse of [true, false]) {
        expect(run(role, reverse).summary.exclusionReasons).toEqual({ 'conflicting-asset-role': 1 });
        expect(existsSync(assets)).toBe(false);
      }
    }
    expect(run('question').summary.imported).toBe(1);
    writeFileSync(join(directory, 'copy.png'), 'distinct synthetic diagram');
    expect(run('source-capture').summary.imported).toBe(1);
    expect(run('explanation').summary.imported).toBe(1);
  });

  it('excludes question visuals until an approved question render asset is mapped', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const record = {
      ...cleanRecord(),
      images: [{ path: 'capture.png', view: 'question' }],
      visuals: [{ location: 'question', kind: 'synthetic-diagram' }],
    };
    const audit = auditSource([record], 'DM', directory)[0];
    const importedRoot = join(directory, 'data', 'imported');
    const hidden = importSource([record], 'DM', approvedManifest(audit, 'source-capture'), directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(hidden.questions).toHaveLength(0);
    expect(hidden.summary.exclusionReasons['question-visual-missing-render-asset']).toBe(1);

    const visible = importSource([record], 'DM', approvedManifest(audit, 'question'), directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(visible.questions).toHaveLength(1);
    expect(visible.questions[0].assets[0].role).toBe('question');

    const missing = { ...record, source_ids: ['synthetic-visual-without-file'], images: [] };
    const missingAudit = auditSource([missing], 'DM', directory)[0];
    expect(missingAudit.eligible).toBe(false);
    expect(missingAudit.reasons).toContain('question-visual-missing-render-asset');
  });

  it('excludes explanation visuals until an approved explanation render asset is mapped', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic explanation image');
    const record = {
      ...cleanRecord(),
      images: [{ path: 'capture.png', view: 'explanation' }],
      visuals: [{ location: 'explanation', kind: 'synthetic-working' }],
    };
    const audit = auditSource([record], 'DM', directory)[0];
    const importedRoot = join(directory, 'data', 'imported');
    const hidden = importSource([record], 'DM', approvedManifest(audit, 'question'), directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(hidden.questions).toHaveLength(0);
    expect(hidden.summary.exclusionReasons['explanation-visual-missing-render-asset']).toBe(1);
    expect(hidden.summary.exclusionReasons['conflicting-asset-role']).toBe(1);

    const visible = importSource([record], 'DM', approvedManifest(audit, 'explanation'), directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(visible.questions).toHaveLength(1);
    expect(visible.questions[0].assets[0].role).toBe('explanation');

    const missing = { ...record, source_ids: ['synthetic-explanation-visual-without-file'], images: [] };
    const missingAudit = auditSource([missing], 'DM', directory)[0];
    expect(missingAudit.eligible).toBe(false);
    expect(missingAudit.reasons).toContain('explanation-visual-missing-render-asset');
  });

  it('does not silently replace explicit table columns with the first data row or drop nested media', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-table-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', 'dm');
    const rows = [['Month', 'Value'], ['January', '10'], ['February', '11']];
    const table = { location: 'question', caption: 'Synthetic counts', rows };
    writeFileSync(join(directory, 'capture.png'), 'synthetic capture');
    for (const changed of [
      { ...table, columns: rows[0], rows: rows.slice(1) },
      { ...table, headers: rows[0], rows: rows.slice(1) },
      { ...table, caption: { text: 'Synthetic counts', validated: false } },
      { ...table, rows: [rows[0], [{ text: 'January', images: [{ path: 'missing.png' }] }, '10']] },
      { ...table, rows: [rows[0], [{ text: 'January', visuals: [{ location: 'question' }] }, '10']] },
    ]) {
      const record = { ...cleanRecord(), tables: [changed] };
      const audit = auditSource([record], 'DM', directory)[0];
      const result = importSource([record], 'DM', approvedManifest(audit, 'question'), directory, assets, output);
      expect(result.questions).toHaveLength(0);
      expect(audit.reasons).toContain('incomplete-question-table');
      expect(existsSync(assets)).toBe(false);
    }
    const intact = { ...cleanRecord(), tables: [table] };
    const audit = auditSource([intact], 'DM', directory)[0];
    const result = importSource([intact], 'DM', approvedManifest(audit, 'question'), directory, assets, output);
    expect(result.questions[0].table).toEqual({ caption: table.caption, columns: rows[0], rows: rows.slice(1) });
  });

  it('rejects withdrawn source media approval even beside a positive asset review', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-media-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', 'dm');
    writeFileSync(join(directory, 'capture.png'), 'synthetic capture');
    const original = auditSource([cleanRecord()], 'DM', directory)[0];
    for (const patch of [
      { mediaReviewed: false },
      { images: [{ path: 'capture.png', mediaReviewed: false }] },
      { visuals: [{ location: 'question', mediaReviewed: 'true' }] },
    ]) {
      const record = { ...cleanRecord(), ...patch };
      const audit = auditSource([record], 'DM', directory)[0];
      expect(audit.sourceDigest).not.toBe(original.sourceDigest);
      const result = importSource([record], 'DM', approvedManifest(audit, 'question'), directory, assets, output);
      expect(result.summary.exclusionReasons['source-media-not-reviewed']).toBe(1);
      expect(result.questions).toHaveLength(0);
      expect(existsSync(assets)).toBe(false);
    }
  });

  it('excludes incomplete question tables before writing a bundle', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const record = {
      ...cleanRecord(),
      source_ids: ['synthetic-ragged-table'],
      images: [],
      tables: [{ location: 'question', rows: [['Month', 'Value'], ['January']] }],
    };
    const audit = auditSource([record], 'DM', directory)[0];
    expect(audit.eligible).toBe(false);
    expect(audit.reasons).toContain('incomplete-question-table');
    const manifest: ValidationManifest = {
      schemaVersion: 2,
      section: 'DM',
      entries: { [audit.sourceRef]: { validated: true, sourceDigest: audit.sourceDigest } },
    };
    const importedRoot = join(directory, 'data', 'imported');
    const bundle = importSource([record], 'DM', manifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions).toHaveLength(0);
    expect(bundle.summary.exclusionReasons['incomplete-question-table']).toBe(1);
  });

  it('excludes explanation tables until the review renderer has an approved representation', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const record = {
      ...cleanRecord(),
      source_ids: ['synthetic-explanation-table'],
      tables: [{ location: 'explanation', rows: [['Step', 'Value'], ['One', '12']] }],
    };
    const audit = auditSource([record], 'DM', directory)[0];
    expect(audit.eligible).toBe(false);
    expect(audit.reasons).toContain('unsupported-explanation-table');
  });

  it('gives imported tables a verified caption and preserves statement explanations', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const tableRecord = {
      ...cleanRecord(),
      source_ids: ['synthetic-captioned-table'],
      images: [],
      tables: [{ location: 'question', rows: [['Month', 'Value'], ['January', '12']] }],
    };
    const tableAudit = auditSource([tableRecord], 'DM', directory)[0];
    expect(tableAudit.eligible).toBe(true);
    const tableManifest: ValidationManifest = {
      schemaVersion: 2,
      section: 'DM',
      entries: { [tableAudit.sourceRef]: { validated: true, sourceDigest: tableAudit.sourceDigest } },
    };
    const importedRoot = join(directory, 'data', 'imported');
    const tableBundle = importSource([tableRecord], 'DM', tableManifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(tableBundle.questions[0].table?.caption).toBe('Which synthetic option follows?');

    const statementRecord = {
      ...cleanRecord(),
      format: 'five_yes_no',
      choices: {},
      correct_answer: null,
      source_ids: ['synthetic-statement-explanations'],
      images: [],
      statements: Array.from({ length: 5 }, (_, index) => ({
        statement: `Synthetic statement ${index + 1}`,
        answer: index % 2 ? 'no' : 'yes',
        explanation: index < 2 ? `Synthetic explanation ${index + 1}` : '',
      })),
    };
    const statementAudit = auditSource([statementRecord], 'DM', directory)[0];
    const statementManifest: ValidationManifest = {
      schemaVersion: 2,
      section: 'DM',
      entries: { [statementAudit.sourceRef]: { validated: true, sourceDigest: statementAudit.sourceDigest } },
    };
    const statementBundle = importSource([statementRecord], 'DM', statementManifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(statementBundle.questions[0].statementExplanations).toEqual({
      s1: 'Synthetic explanation 1',
      s2: 'Synthetic explanation 2',
    });
  });

  it('preserves only explicit question and explanation asset classifications', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic question image');
    writeFileSync(join(directory, 'solution.png'), 'synthetic explanation image');
    const record = {
      ...cleanRecord(),
      images: [
        { path: 'capture.png', view: 'question' },
        { path: 'solution.png', view: 'explanation' },
      ],
    };
    const audit = auditSource([record], 'DM', directory)[0];
    const manifest: ValidationManifest = {
      schemaVersion: 2,
      section: 'DM',
      entries: { [audit.sourceRef]: {
        validated: true,
        sourceDigest: audit.sourceDigest,
        mediaReviewed: true,
        assetReviews: {
          'asset-01': { sourcePath: 'capture.png', contentDigest: audit.assets[0].contentDigest, mediaReviewed: true, role: 'question' },
          'asset-02': { sourcePath: 'solution.png', contentDigest: audit.assets[1].contentDigest, mediaReviewed: true, role: 'explanation' },
        },
      } },
    };
    const importedRoot = join(directory, 'data', 'imported');
    const bundle = importSource([record], 'DM', manifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions[0].assets.map((asset) => asset.role)).toEqual(['question', 'explanation']);
  });

  it('rejects unknown asset classifications instead of inferring a render role', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const record = cleanRecord();
    const audit = auditSource([record], 'DM', directory)[0];
    const manifest: ValidationManifest = {
      schemaVersion: 2,
      section: 'DM',
      entries: { [audit.sourceRef]: {
        validated: true,
        sourceDigest: audit.sourceDigest,
        mediaReviewed: true,
        assetReviews: { 'asset-01': { sourcePath: 'capture.png', contentDigest: audit.assets[0].contentDigest, mediaReviewed: true, role: 'thumbnail' as never } },
      } },
    };
    const importedRoot = join(directory, 'data', 'imported');
    const bundle = importSource([record], 'DM', manifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions).toHaveLength(0);
    expect(bundle.summary.exclusionReasons['invalid-asset-role']).toBe(1);
  });

  it('checks the resolved asset extension before copying a reviewed image alias', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-media-'));
    const output = join(directory, 'synthetic', 'private');
    const assets = join(output, 'assets', 'dm');
    writeFileSync(join(directory, 'not-an-image.bin'), 'synthetic bytes');
    symlinkSync(join(directory, 'not-an-image.bin'), join(directory, 'capture.png'));
    const record = cleanRecord();
    const audit = auditSource([record], 'DM', directory)[0];
    const result = importSource([record], 'DM', approvedManifest(audit, 'question'), directory, assets, output);
    expect(result.questions).toHaveLength(0);
    expect(result.summary.exclusionReasons['unsupported-asset-type']).toBe(1);
    expect(existsSync(assets)).toBe(false);
  });

  it('rejects a source asset symlink that escapes the authorised asset root', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const outside = mkdtempSync(join(tmpdir(), 'medentry-outside-'));
    writeFileSync(join(outside, 'capture.png'), 'outside bytes');
    symlinkSync(join(outside, 'capture.png'), join(directory, 'capture.png'));
    const audit = auditSource([cleanRecord()], 'DM', directory)[0];
    expect(audit.eligible).toBe(false);
    expect(audit.reasons).toContain('missing-or-unsafe-asset');
  });

  it('rejects an output path whose parent symlink escapes the ignored local directory', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-output-'));
    const outside = mkdtempSync(join(tmpdir(), 'medentry-output-outside-'));
    symlinkSync(outside, join(directory, 'escape'));
    expect(() => assertOutputWithin(directory, join(directory, 'escape', 'bank.json'))).toThrow(/resolves outside/);
  });

  it('rejects an existing asset-output directory symlink that escapes the private imported root', () => {
    const repository = mkdtempSync(join(tmpdir(), 'medentry-cli-'));
    const outside = mkdtempSync(join(tmpdir(), 'medentry-assets-outside-'));
    const importedRoot = join(repository, 'data', 'imported');
    const assetsRoot = join(importedRoot, 'assets');
    const sectionAssets = join(assetsRoot, 'dm');
    const output = join(importedRoot, 'dm-bank.json');
    mkdirSync(assetsRoot, { recursive: true });
    symlinkSync(outside, sectionAssets);

    expect(() => resolveImportCliOutputs(repository, output, sectionAssets)).toThrow(/resolves outside/);
  });

  it('rejects a symlinked private imported-data base instead of trusting its real path', () => {
    const repository = mkdtempSync(join(tmpdir(), 'medentry-cli-'));
    const publicOutput = join(repository, 'public', 'redirected-imports');
    const importedRoot = join(repository, 'data', 'imported');
    mkdirSync(publicOutput, { recursive: true });
    mkdirSync(join(repository, 'data'), { recursive: true });
    symlinkSync(publicOutput, importedRoot);

    expect(() => resolveImportCliOutputs(
      repository,
      join(importedRoot, 'dm-bank.json'),
      join(importedRoot, 'assets', 'dm'),
    )).toThrow(/path component must not be a symbolic link/);
  });

  it('rejects a symlinked private assets base instead of writing reviewed media through it', () => {
    const repository = mkdtempSync(join(tmpdir(), 'medentry-cli-'));
    const importedRoot = join(repository, 'data', 'imported');
    const assetsRoot = join(importedRoot, 'assets');
    const publicOutput = join(repository, 'public', 'redirected-assets');
    mkdirSync(importedRoot, { recursive: true });
    mkdirSync(publicOutput, { recursive: true });
    symlinkSync(publicOutput, assetsRoot);

    expect(() => resolveImportCliOutputs(
      repository,
      join(importedRoot, 'dm-bank.json'),
      join(assetsRoot, 'dm'),
    )).toThrow(/path component must not be a symbolic link/);
  });

  it('rejects a symlinked data ancestor before creating the private imported-data base', () => {
    const repository = mkdtempSync(join(tmpdir(), 'medentry-cli-'));
    const publicOutput = join(repository, 'public', 'redirected-data');
    mkdirSync(publicOutput, { recursive: true });
    symlinkSync(publicOutput, join(repository, 'data'));

    expect(() => resolveImportCliOutputs(
      repository,
      join(repository, 'data', 'imported', 'dm-bank.json'),
      join(repository, 'data', 'imported', 'assets', 'dm'),
    )).toThrow(/path component must not be a symbolic link/);
    expect(() => resolveAuditCliOutput(
      repository,
      join(repository, 'data', 'imported', 'dm-candidates.json'),
    )).toThrow(/path component must not be a symbolic link/);
  });

  it('confines CLI bundles and reviewed media to private imported-data subdirectories', () => {
    const repository = mkdtempSync(join(tmpdir(), 'medentry-cli-'));
    const output = join(repository, 'data', 'imported', 'dm-bank.json');
    const assets = join(repository, 'data', 'imported', 'assets', 'dm');
    const paths = resolveImportCliOutputs(repository, output, assets);
    expect(paths).toEqual({ importedRoot: join(repository, 'data', 'imported'), bundleOutput: output, assetsOutput: assets });
    expect(() => resolveImportCliOutputs(repository, join(repository, 'dist', 'dm-bank.json'), assets)).toThrow(/inside/);
    expect(() => resolveImportCliOutputs(repository, output, join(repository, 'public', 'imported-question-assets'))).toThrow(/inside/);
  });

  it('accepts only five-statement records with exactly five strict Yes or No answers', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const fiveStatement = {
      ...cleanRecord(),
      format: 'five_yes_no',
      choices: {},
      correct_answer: null,
      source_ids: ['synthetic-five-statement'],
      statements: Array.from({ length: 5 }, (_, index) => ({ statement: `Synthetic statement ${index + 1}`, answer: index % 2 ? 'no' : 'yes' })),
    };
    expect(auditSource([fiveStatement], 'DM', directory)[0].eligible).toBe(true);
    const labels = fiveStatement.statements.map(row => row.answer.toUpperCase());
    expect(auditSource([{ ...fiveStatement, correct_answer: labels }], 'DM', directory)[0].eligible).toBe(true);
    for (const wrong of ['B', labels.slice(1), ['No', ...labels.slice(1)]]) {
      expect(auditSource([{ ...fiveStatement, correct_answer: wrong }], 'DM', directory)[0].reasons).toContain('conflicting-statement-answer');
    }
    const invalid = { ...fiveStatement, statements: [...fiveStatement.statements.slice(0, 4), { statement: 'Synthetic statement 5', answer: 'maybe' }] };
    expect(auditSource([invalid], 'DM', directory)[0].reasons).toContain('incomplete-five-statement-answer');
    for (const answer of ['yes', 'no']) {
      const duplicate = { ...fiveStatement, statements: [...fiveStatement.statements.slice(0, 4), { statement: ' Synthetic   statement 1 ', answer }] };
      const audits = auditSource([duplicate], 'DM', directory);
      expect(audits[0].reasons).toContain('duplicate-statement-text');
      expect(candidateManifest(audits, 'DM').entries).toEqual({});
    }
  });

  it.each(['statement', 'explanation_read', 'review_answer', 'explanation_review'] as const)(
    'does not discard unmapped media in %s', component => {
      const directory = mkdtempSync(join(tmpdir(), 'medentry-dm-media-'));
      const output = join(directory, 'synthetic', 'private');
      const assets = join(output, 'assets', 'dm');
      writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
      const row = {
        ...cleanRecord(), format: 'five_yes_no', choices: {}, correct_answer: null,
        statements: Array.from({ length: 5 }, (_, i) => ({ statement: `Statement ${i + 1}`, answer: i % 2 ? 'Yes' : 'No' })),
        explanation_read: { status: 'captured' }, review_answer: { status: 'verified' },
        explanation_review: { status: 'captured', answer_status: 'verified' },
      };
      const original = auditSource([row], 'DM', directory)[0];
      for (const field of ['images', 'visuals', 'tables']) {
        const changed = structuredClone(row);
        const target = component === 'statement' ? changed.statements[0] : changed[component];
        Object.assign(target, { [field]: [{ location: 'question', path: 'missing.png', check: ['Unresolved'], validated: false }] });
        const audit = auditSource([changed], 'DM', directory)[0];
        expect(audit.reasons).toContain('unmapped-nested-media');
        expect(candidateManifest([audit], 'DM').entries).toEqual({});
        for (const approval of [original, audit]) {
          const result = importSource([changed], 'DM', approvedManifest(approval, 'question'), directory, assets, output);
          expect(result.questions).toHaveLength(0);
          expect(result.summary.exclusionReasons['unmapped-nested-media']).toBe(1);
          expect(existsSync(assets)).toBe(false);
        }
      }
      const target = component === 'statement' ? row.statements[0] : row[component];
      Object.assign(target, { images: [], visuals: [], tables: [] });
      const audit = auditSource([row], 'DM', directory)[0];
      expect(importSource([row], 'DM', approvedManifest(audit, 'question'), directory, assets, output).questions).toHaveLength(1);
    },
  );

  it('keeps unresolved statement evidence and malformed explanations out of five-statement imports', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assets = join(importedRoot, 'assets', 'dm');
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const record = {
      ...cleanRecord(), format: 'five_yes_no', choices: {}, correct_answer: null,
      statements: Array.from({ length: 5 }, (_, i) => ({
        statement: `Statement ${i + 1}`, answer: i % 2 ? 'Yes' : 'No', explanation: '',
        complete: true, validated: true, answer_status: 'verified', check: [],
      })),
    };
    const original = auditSource([record], 'DM', directory)[0];
    expect(original.eligible).toBe(true);
    expect(candidateManifest([original], 'DM').entries[original.sourceRef].validated).toBe(false);
    for (const [patch, reason] of [
      [{ complete: false }, 'source-not-complete'],
      [{ validated: false }, 'source-not-validated'],
      [{ validated: 'true' }, 'source-not-validated'],
      [{ answer_status: 'pending' }, 'unverified-answer'],
      [{ explanation_status: 'partial' }, 'incomplete-explanation'],
      [{ check: ['Unresolved'] }, 'outstanding-source-checks'],
      [{ check: 'pending' }, 'outstanding-source-checks'],
      [{ explanation: { text: 'Nested content' } }, 'malformed-statement-explanation'],
    ] as const) {
      const changed = structuredClone(record);
      Object.assign(changed.statements[2], patch);
      const current = auditSource([changed], 'DM', directory)[0];
      expect(current.sourceDigest).not.toBe(original.sourceDigest);
      expect(current.reasons).toContain(reason);
      expect(candidateManifest([current], 'DM').entries).toEqual({});
      for (const audit of [original, current]) {
        const bundle = importSource([changed], 'DM', approvedManifest(audit), directory, assets, importedRoot);
        expect(bundle.summary.exclusionReasons[reason]).toBe(1);
        expect(bundle.questions).toHaveLength(0);
        expect(existsSync(assets)).toBe(false);
      }
    }
    const accepted = importSource([record], 'DM', approvedManifest(original), directory, assets, importedRoot);
    expect(accepted.questions[0].correct).toEqual({ s1: 'No', s2: 'Yes', s3: 'No', s4: 'Yes', s5: 'No' });
  });

  it('rejects withdrawn table and media decisions, merged cells and empty source files', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    const assets = join(importedRoot, 'assets', 'dm');
    const capture = join(directory, 'capture.png');
    writeFileSync(capture, 'synthetic image bytes');
    const table = {
      location: 'question', complete: true, validated: true,
      rows: [['Item', 'Value'], [{ text: 'Row', colSpan: 1, rowspan: '1' }, '12']],
    };
    const valid = { ...cleanRecord(), tables: [table] };
    const original = auditSource([valid], 'DM', directory)[0];
    expect(original.eligible).toBe(true);
    const rejected = (record: SourceRecord, reason: string) => {
      const audit = auditSource([record], 'DM', directory)[0];
      expect(audit.reasons).toContain(reason);
      expect(candidateManifest([audit], 'DM').entries).toEqual({});
      const bundle = importSource([record], 'DM', approvedManifest(audit, 'question'), directory, assets, importedRoot);
      expect(bundle.questions).toHaveLength(0);
      expect(bundle.summary.exclusionReasons[reason]).toBe(1);
      expect(existsSync(assets)).toBe(false);
    };
    rejected({ ...valid, tables: [{ ...table, validated: false }] }, 'source-not-validated');
    rejected({ ...valid, images: [{ path: 'capture.png', complete: false }] }, 'source-not-complete');
    rejected({ ...valid, visuals: [{ location: 'question', validated: false }] }, 'source-not-validated');
    for (const span of ['rowspan', 'colspan', 'rowSpan', 'colSpan']) {
      const changed = structuredClone(valid);
      Object.assign(changed.tables[0].rows[1][0], { [span]: 2 });
      rejected(changed, 'incomplete-question-table');
    }
    writeFileSync(capture, '');
    rejected(valid, 'missing-or-unsafe-asset');
    expect(importSource([valid], 'DM', approvedManifest(original), directory, assets, importedRoot)
      .summary.exclusionReasons['missing-or-unsafe-asset']).toBe(1);
    expect(existsSync(assets)).toBe(false);
  });

  it.each(['header', 'body', 'explanation_read', 'review_answer', 'explanation_review'] as const)(
    'requires consistent review evidence in %s even with a matching manifest',
    (component) => {
      const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
      const importedRoot = join(directory, 'data', 'imported');
      const assets = join(importedRoot, 'assets', 'dm');
      writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
      const evidence = { validated: true, complete: true, check: [], answer_status: 'verified' };
      const record = {
        ...cleanRecord(),
        review_answer: { ...evidence, status: 'verified', review_label: 'B' },
        explanation_read: { ...evidence, status: 'captured' },
        explanation_review: { ...evidence, status: 'captured', original_label: 'B' },
        tables: [{ location: 'question', rows: [
          [{ text: 'Heading', ...evidence }, { text: 'Value' }],
          [{ text: 'Row', ...evidence }, { text: '12' }],
        ] }],
      };
      const original = auditSource([record], 'DM', directory)[0];
      expect(original.eligible).toBe(true);
      expect(candidateManifest([original], 'DM').entries[original.sourceRef].validated).toBe(false);
      for (const [patch, reason] of [
        [{ complete: false }, 'source-not-complete'],
        [{ validated: false }, 'source-not-validated'],
        [{ validated: 'true' }, 'source-not-validated'],
        [{ check: ['Unresolved'] }, 'outstanding-source-checks'],
        [{ answer_status: 'pending' }, 'unverified-answer'],
        [{ explanation_status: 'partial' }, 'incomplete-explanation'],
      ] as const) {
        const changed = structuredClone(record);
        const target = component === 'header' || component === 'body'
          ? changed.tables[0].rows[component === 'header' ? 0 : 1][0] : changed[component];
        Object.assign(target, patch);
        const current = auditSource([changed], 'DM', directory)[0];
        expect(current.sourceDigest).not.toBe(original.sourceDigest);
        expect(current.reasons).toContain(reason);
        expect(candidateManifest([current], 'DM').entries).toEqual({});
        const bundle = importSource([changed], 'DM', approvedManifest(current), directory, assets, importedRoot);
        expect(bundle.questions).toHaveLength(0);
        expect(bundle.summary.exclusionReasons[reason]).toBe(1);
        expect(existsSync(assets)).toBe(false);
      }
      const approved = importSource([record], 'DM', approvedManifest(original), directory, assets, importedRoot);
      expect(approved.questions[0].table).toMatchObject({ columns: ['Heading', 'Value'], rows: [['Row', '12']] });
      expect(approved.questions[0].correct).toBe('B');
    },
  );

  it('excludes reviewed assets that the private provider cannot render', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.svg'), '<svg xmlns="http://www.w3.org/2000/svg" />');
    const record = { ...cleanRecord(), images: [{ path: 'capture.svg', view: 'question' }] };
    const audit = auditSource([record], 'DM', directory)[0];
    expect(audit.eligible).toBe(false);
    expect(audit.reasons).toContain('unsupported-asset-type');
  });

  it.each(['DM', 'QR'] as const)('distinguishes ambiguous lowercase labels from exact IDs in %s', section => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-id-'));
    const output = join(directory, 'data', 'imported');
    const run = (choice: string, answer: string, second = 'Second') => {
      const row = { ...cleanRecord(), section, images: [], choices: { A: choice, B: second }, correct_answer: answer };
      const [audit] = auditSource([row], section);
      const manifest = candidateManifest([audit], section);
      manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
      return importSource([row], section, manifest, directory, join(output, 'assets', section.toLowerCase()), output);
    };
    for (const displayed of ['B', 'b']) {
      expect(run(displayed, 'b').summary.exclusionReasons).toEqual({ 'ambiguous-answer-mapping': 1 });
      expect(run(displayed, 'B').questions[0].correct).toBe('B');
      expect(run('Other', 'b', displayed).questions[0].correct).toBe('B');
    }
    expect(run('Other', 'b').questions[0].correct).toBe('B');
    expect(run('Other', 'Other').questions[0].correct).toBe('A');
  });

  it.each(['DM', 'QR'] as const)('binds %s approvals to an unambiguous source identity', section => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-id-'));
    const output = join(directory, 'data', 'imported');
    const base = { ...cleanRecord(), section, images: [] };
    const row = (ids: unknown) => ({ ...base, source_ids: ids });
    const approve = (ids: string[]) => {
      const [audit] = auditSource([row(ids)], section);
      const manifest = candidateManifest([audit], section);
      manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
      return (next: unknown) => importSource([row(next)], section, manifest, directory, join(output, 'assets', section.toLowerCase()), output);
    };
    const singleton = approve(['a']);
    expect(singleton(['a']).questions[0].source.ref).toBe(section.toLowerCase() + '-ca978112ca1bbdcafac231b3');
    for (const invalid of [['a', null], ['a', 3], ['a', ''], ['a', 'a'], [' a'], [], 'a', null]) {
      expect(singleton(invalid).summary.exclusionReasons).toEqual({ 'malformed-source-ids': 1 });
      expect(candidateManifest(auditSource([row(invalid)], section), section).entries).toEqual({});
    }
    const variants = [['a:b'], ['a', 'b'], ['a:b', 'c'], ['a', 'b:c'], ['a:b:c']];
    const audits = auditSource(variants.map(row), section);
    expect(audits.every(audit => audit.eligible)).toBe(true);
    expect(new Set(audits.map(audit => audit.sourceRef)).size).toBe(variants.length);
    expect(new Set(audits.map(audit => audit.sourceDigest)).size).toBe(variants.length);
    for (const original of variants) {
      const run = approve(original);
      expect(run([...original].reverse()).questions).toHaveLength(1);
      for (const changed of variants.filter(ids => ids !== original)) {
        expect(run(changed).questions).toHaveLength(0);
      }
    }
  });

  it('retains malformed source evidence through nested VR conversion and excludes the passage', () => {
    const root = syntheticVrRoot();
    Object.assign(root.passages[0].questions[0], { source_ids: null });
    const [bad, other] = auditSource(root, 'VR');
    expect(bad.reasons).toContain('malformed-source-ids');
    expect(other.reasons).toContain('incomplete-vr-passage');
  });

  it('excludes duplicate choice ids and ambiguous text answers before bundle creation', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const duplicateIds = { ...cleanRecord(), choices: { a: 'Alpha', A: 'Beta', B: 'Gamma' }, correct_answer: 'B' };
    const duplicateAudit = auditSource([duplicateIds], 'DM', directory)[0];
    expect(duplicateAudit.reasons).toContain('duplicate-choice-id');

    const ambiguousText = { ...cleanRecord(), choices: { A: 'Same', B: 'Same', C: 'Different' }, correct_answer: 'Same' };
    const ambiguousAudit = auditSource([ambiguousText], 'DM', directory)[0];
    expect(ambiguousAudit.reasons).toContain('ambiguous-answer-mapping');
  });

  it('treats an exact option id as authoritative when another option has the same text', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const record = { ...cleanRecord(), choices: { A: 'B', B: 'Beta', C: 'Gamma' }, correct_answer: 'B' };
    const audit = auditSource([record], 'DM', directory)[0];
    expect(audit.eligible).toBe(true);

    const bundle = importSource([record], 'DM', approvedManifest(audit), directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions[0].correct).toBe('B');
    expect(bundle.schemaVersion).toBe(3);
    expect(bundle.provenance.bundleContentDigest).toMatch(/^[a-f0-9]{64}$/);
    const bundlePath = join(importedRoot, 'dm.bundle.json');
    writeFileSync(bundlePath, JSON.stringify(bundle));
    const provider = createQuestionSource([bundlePath], importedRoot, [bundle.provenance.bundleContentDigest]);
    expect(provider.questionById(bundle.questions[0].id)?.correct).toBe('B');
  });

  it('excludes source structures that would otherwise be silently dropped by the renderer contract', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');

    const malformedImage = { ...cleanRecord(), images: [{ path: '', view: 'question' }] };
    expect(auditSource([malformedImage], 'DM', directory)[0].reasons).toContain('malformed-image-reference');

    const unsupportedVisual = { ...cleanRecord(), visuals: [{ location: 'sidebar', kind: 'synthetic-diagram' }] };
    expect(auditSource([unsupportedVisual], 'DM', directory)[0].reasons).toContain('unsupported-visual-location');

    const multipleTables = {
      ...cleanRecord(),
      tables: [
        { location: 'question', rows: [['A'], ['1']] },
        { location: 'question', rows: [['B'], ['2']] },
      ],
    };
    expect(auditSource([multipleTables], 'DM', directory)[0].reasons).toContain('unsupported-multiple-question-tables');
  });

  it('accepts only explicit question or explanation table locations', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const unsupported = {
      ...cleanRecord(),
      source_ids: ['synthetic-sidebar-table'],
      tables: [{ location: 'sidebar', rows: [['Label', 'Value'], ['Synthetic', '1']] }],
    };
    const unsupportedAudit = auditSource([unsupported], 'DM', directory)[0];
    expect(unsupportedAudit.reasons).toContain('unsupported-table-location');
    expect(unsupportedAudit.reasons).not.toContain('incomplete-question-table');

    const bundle = importSource([unsupported], 'DM', approvedManifest(unsupportedAudit), directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions).toHaveLength(0);
    expect(bundle.summary.exclusionReasons['unsupported-table-location']).toBe(1);

    const blank = { ...unsupported, source_ids: ['synthetic-blank-table-location'], tables: [{ location: '', rows: [['Label'], ['Synthetic']] }] };
    expect(auditSource([blank], 'DM', directory)[0].reasons).toContain('unsupported-table-location');

    const question = { ...unsupported, source_ids: ['synthetic-question-table'], tables: [{ location: 'question', rows: [['Label'], ['Synthetic']] }] };
    expect(auditSource([question], 'DM', directory)[0].reasons).not.toContain('unsupported-table-location');
  });

  it('rejects stale asset approvals that do not correspond to a source image', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const record = cleanRecord();
    const audit = auditSource([record], 'DM', directory)[0];
    const manifest = approvedManifest(audit);
    manifest.entries[audit.sourceRef].assetReviews!['asset-02'] = {
      sourcePath: 'capture.png',
      contentDigest: audit.assets[0].contentDigest,
      mediaReviewed: true,
      role: 'source-capture',
    };

    const bundle = importSource([record], 'DM', manifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(bundle.questions).toHaveLength(0);
    expect(bundle.summary.exclusionReasons['unexpected-asset-review']).toBe(1);
  });

  it.each(['DM', 'QR'] as const)('excludes conflicting %s revisions before the old approval can copy any media', section => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-conflict-'));
    const output = join(directory, 'data', 'imported');
    const assets = join(output, 'assets', section.toLowerCase());
    writeFileSync(join(directory, 'capture.png'), 'Synthetic bytes');
    const original = { ...cleanRecord(), section };
    const separate = { ...original, source_ids: ['synthetic-other'], images: [] };
    const [first, second] = auditSource([original, separate], section, directory);
    const manifest = { ...approvedManifest(first, 'question'), section };
    manifest.entries[second.sourceRef] = { validated: true, sourceDigest: second.sourceDigest };
    for (const patch of [
      { validated: false }, { complete: false }, { answer_status: 'unverified' }, { explanation_status: 'pending' },
      { correct_answer: 'Alpha' }, { images: [] }, { check: ['Unresolved'] }, { last_review_error: 'Unresolved' },
      { last_explanation_issue: 'Unresolved' }, { explanation_candidates: ['Unresolved'] },
      { check_answer_match: true }, { option_order_changed: true },
    ]) {
      const changed = { ...original, ...patch };
      for (const input of [[original, changed, separate], [changed, original, separate]]) {
        const before = structuredClone(input);
        const audits = auditSource(input, section, directory);
        const bundle = importSource(input, section, manifest, directory, assets, output);
        expect(bundle.questions.map(question => question.source.ref)).toEqual([second.sourceRef]);
        expect(bundle.summary.exclusionReasons['conflicting-source-revisions']).toBe(2);
        expect(Object.keys(candidateManifest(audits, section).entries)).toEqual([second.sourceRef]);
        expect(existsSync(assets)).toBe(false);
        expect(input).toEqual(before);
      }
    }
  });

  it.each(['DM', 'QR'] as const)('checks both %s review flags regardless of revision order', section => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-review-conflict-'));
    const output = join(directory, 'data', 'imported');
    const assets = join(output, 'assets', section.toLowerCase());
    const original = { ...cleanRecord(), section, images: [] };
    const [first] = auditSource([original], section);
    const manifest = candidateManifest([first], section);
    manifest.entries[first.sourceRef] = { validated: true, sourceDigest: first.sourceDigest };
    for (const flag of ['check_answer_match', 'option_order_changed']) {
      const rejected = { ...original, [flag]: true };
      const cleared = { ...original, [flag]: false };
      for (const input of [[original, rejected], [rejected, original]]) {
        const bundle = importSource(input, section, manifest, directory, assets, output);
        expect(bundle.questions).toHaveLength(0);
        expect(bundle.summary.exclusionReasons['outstanding-source-checks']).toBe(1);
        expect(bundle.summary.exclusionReasons['conflicting-source-revisions']).toBe(2);
      }
      const [checked] = auditSource([cleared], section);
      expect(checked.eligible).toBe(true);
      expect(checked.sourceDigest).not.toBe(first.sourceDigest);
      const renewed = candidateManifest([checked], section);
      renewed.entries[checked.sourceRef] = { validated: true, sourceDigest: checked.sourceDigest };
      expect(importSource([cleared, { ...cleared }], section, renewed, directory, assets, output).questions).toHaveLength(1);
    }
  });

  it('does not let a matching digest override conflicting eligibility', () => {
    const original = { ...cleanRecord(), images: [] };
    // Model a review decision visible to validation outside the serialized
    // own fields that make up the source content digest.
    const rejected: SourceRecord = Object.assign(Object.create({ check_answer_match: true }), original);
    const [first] = auditSource([original], 'DM');
    const [second] = auditSource([rejected], 'DM');
    expect(first.eligible).toBe(true);
    expect(second.eligible).toBe(false);
    expect(first.sourceDigest).toBe(second.sourceDigest);
    for (const input of [[original, rejected], [rejected, original]]) {
      const audits = auditSource(input, 'DM');
      expect(audits.every(audit => audit.reasons.includes('conflicting-source-revisions'))).toBe(true);
      expect(candidateManifest(audits, 'DM').entries).toEqual({});
    }
  });

  it('disqualifies an approved VR passage when an ungrouped revision withdraws a member', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-conflict-'));
    const output = join(directory, 'data', 'imported');
    const rows = recordsFromRoot(syntheticVrRoot());
    const audits = auditSource(rows, 'VR');
    const manifest = candidateManifest(audits, 'VR');
    for (const audit of audits) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
    const withdrawn = { ...rows[0], group_id: '', validated: false };
    for (const input of [[withdrawn, ...rows], [...rows, withdrawn]]) {
      const bundle = importSource(input, 'VR', manifest, directory, join(output, 'assets', 'vr'), output);
      expect(bundle.questions).toHaveLength(0);
      expect(bundle.summary.exclusionReasons['duplicate-source-ref']).toBe(2);
      expect(bundle.summary.exclusionReasons['incomplete-vr-passage']).toBe(3);
      expect(candidateManifest(auditSource(input, 'VR'), 'VR').entries).toEqual({});
    }
  });

  it('imports the first validated duplicate source record and excludes later duplicates', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    const importedRoot = join(directory, 'data', 'imported');
    writeFileSync(join(directory, 'capture.png'), 'synthetic image bytes');
    const record = cleanRecord();
    const audit = auditSource([record], 'DM', directory)[0];
    const manifest = approvedManifest(audit, 'question');
    const bundle = importSource([record, { ...record }], 'DM', manifest, directory, join(importedRoot, 'assets', 'dm'), importedRoot);

    expect(bundle.questions).toHaveLength(1);
    expect(bundle.exclusions).toEqual([expect.objectContaining({ sourceRef: audit.sourceRef, reasons: ['duplicate-source-ref'] })]);
    expect(bundle.summary).toMatchObject({ total: 2, imported: 1, excluded: 1, exclusionReasons: { 'duplicate-source-ref': 1 } });
  });
});
