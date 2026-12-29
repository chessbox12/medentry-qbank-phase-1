import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createQuestionSource } from '../../server/question-source.js';
import type { SourceRecord, ValidationManifest } from '../../scripts/question-import/contract.js';
import { importSource, resolveImportCliOutputs } from '../../scripts/question-import/import-bank.js';
import { assertOutputWithin, auditSource, candidateManifest, recordsFromRoot, resolveAuditCliOutput } from '../../scripts/question-import/validate.js';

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
      passage: 'A synthetic passage shared by two questions.',
      questions: [{
        ...common,
        id: 'synthetic-vr-single',
        format: 'single_choice',
        prompt_or_combined_text: 'Which synthetic option is supported?',
        choices: { A: 'Alpha', B: 'Beta', C: 'Gamma', D: 'Delta' },
        correct_answer: 'B',
        explanation: 'Beta is supported by the synthetic passage.',
        suggested_topics: ['Reading Comprehension'],
      }, {
        ...common,
        id: 'synthetic-vr-tfct',
        format: 'true_false_cant_tell',
        prompt_or_combined_text: 'The passage provides enough information to decide this claim.',
        choices: { T: 'True', F: 'False', C: "Can't Tell" },
        correct_answer: "Can't Tell",
        explanation: 'The synthetic passage does not decide the claim.',
        suggested_topics: ['T/F/CT'],
      }],
    }],
  };
}

function syntheticVrCapture() {
  const questions: SourceRecord[] = Array.from({ length: 4 }, (_, index) => {
    const label = index === 0 ? 'C' : 'B';
    const optionText = index === 0 ? 'Can’t Tell' : 'Green';
    const block = index === 0 ? 'OA. True\n0B. False\n©C. Can’t Tell' : 'OA. Red\nOB. Green\nOC. Yellow\nOD. Blue';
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
  it('audits strictly matched legacy VR captures without inferring validation or mutating the source', () => {
    const root = syntheticVrCapture();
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
    expect(bundle.questions[0]).toMatchObject({ renderer: 'tfct', correct: "Can't Tell", prompt: 'Synthetic reading task 1' });
    expect(bundle.questions[1]).toMatchObject({ renderer: 'single', correct: 'B', options: [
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
    expect(bundle.summary.exclusionReasons).toEqual({ 'incomplete-vr-passage': 1, 'not-explicitly-validated': 1 });
    expect(existsSync(assets)).toBe(false);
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
      [{ correct_answer_text: 'Alpha' }, 'conflicting-answer-text'],
      [{ review_answer: { status: 'verified', option_text: 'Alpha' } }, 'conflicting-answer-text'],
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
    expect(importSource(root, 'VR', manifest, directory, assets, importedRoot).questions).toHaveLength(2);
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
      expect(bundle.summary.exclusionReasons).toEqual({ [reason]: 1, 'incomplete-vr-passage': 1 });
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

  it('imports synthetic VR passage groups and TFCT answers without exposing raw passage ids', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-vr-'));
    const importedRoot = join(directory, 'data', 'imported');
    const root = syntheticVrRoot();
    const records = recordsFromRoot(root);
    expect(records).toHaveLength(2);
    expect(records[0].group_id).toMatch(/^vrg-[a-f0-9]{24}$/);
    expect(records[1].group_id).toBe(records[0].group_id);
    expect(String(records[0].group_id)).not.toContain('synthetic-passage-one');

    const reordered = structuredClone(root);
    reordered.passages[0].questions.reverse();
    expect(recordsFromRoot(reordered).map((record) => record.group_id)).toEqual([records[0].group_id, records[0].group_id]);

    const audits = auditSource(root, 'VR', directory);
    expect(audits.map((audit) => audit.eligible)).toEqual([true, true]);
    const manifest = candidateManifest(audits, 'VR');
    for (const audit of audits) manifest.entries[audit.sourceRef] = { validated: true, sourceDigest: audit.sourceDigest };
    const bundle = importSource(root, 'VR', manifest, directory, join(importedRoot, 'assets', 'vr'), importedRoot);
    expect(bundle.summary).toMatchObject({ imported: 2, excluded: 0 });
    expect(bundle.questions.map((question) => question.groupId)).toEqual([records[0].group_id, records[0].group_id]);
    expect(bundle.questions[0]).toMatchObject({ renderer: 'single', correct: 'B' });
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
    expect(conflictAudits).toHaveLength(3);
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

    const visible = importSource([record], 'DM', approvedManifest(audit, 'explanation'), directory, join(importedRoot, 'assets', 'dm'), importedRoot);
    expect(visible.questions).toHaveLength(1);
    expect(visible.questions[0].assets[0].role).toBe('explanation');

    const missing = { ...record, source_ids: ['synthetic-explanation-visual-without-file'], images: [] };
    const missingAudit = auditSource([missing], 'DM', directory)[0];
    expect(missingAudit.eligible).toBe(false);
    expect(missingAudit.reasons).toContain('explanation-visual-missing-render-asset');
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
    const invalid = { ...fiveStatement, statements: [...fiveStatement.statements.slice(0, 4), { statement: 'Synthetic statement 5', answer: 'maybe' }] };
    expect(auditSource([invalid], 'DM', directory)[0].reasons).toContain('incomplete-five-statement-answer');
    for (const answer of ['yes', 'no']) {
      const duplicate = { ...fiveStatement, statements: [...fiveStatement.statements.slice(0, 4), { statement: ' Synthetic   statement 1 ', answer }] };
      const audits = auditSource([duplicate], 'DM', directory);
      expect(audits[0].reasons).toContain('duplicate-statement-text');
      expect(candidateManifest(audits, 'DM').entries).toEqual({});
    }
  });

  it('excludes reviewed assets that the private provider cannot render', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-import-'));
    writeFileSync(join(directory, 'capture.svg'), '<svg xmlns="http://www.w3.org/2000/svg" />');
    const record = { ...cleanRecord(), images: [{ path: 'capture.svg', view: 'question' }] };
    const audit = auditSource([record], 'DM', directory)[0];
    expect(audit.eligible).toBe(false);
    expect(audit.reasons).toContain('unsupported-asset-type');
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
