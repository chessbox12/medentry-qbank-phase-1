import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AuditRecord, ImportedQuestion, ImportSection, SourceRecord, ValidationManifest } from './contract.js';

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function choiceEntries(record: SourceRecord): Array<[string, string]> {
  if (Array.isArray(record.choices)) {
    return record.choices.flatMap((value, index) => text(value) ? [[String.fromCharCode(65 + index), text(value)] as [string, string]] : []);
  }
  if (object(record.choices)) {
    return Object.entries(record.choices).flatMap(([key, value]) => text(value) ? [[key.toUpperCase(), text(value)] as [string, string]] : []).sort(([left], [right]) => left.localeCompare(right));
  }
  return [];
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (object(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

function contentProjection(record: SourceRecord) {
  const keys = ['section', 'format', 'group_id', 'stimulus', 'prompt_or_combined_text', 'choices', 'statements', 'correct_answer', 'explanation', 'explanation_read', 'suggested_topics', 'tables', 'visuals', 'images', 'check'];
  // Bind optional source evidence without changing digests for records that never had it.
  const reviewKeys = ['complete', 'validated', 'answer_status', 'explanation_status', 'correct_answer_text',
    'review_answer', 'explanation_review', 'last_review_error', 'last_explanation_issue', 'explanation_candidates'];
  keys.push(...reviewKeys.filter((key) => Object.hasOwn(record, key)));
  return Object.fromEntries(keys.map((key) => [key, record[key]]));
}

export function sourceDigest(record: SourceRecord): string {
  return createHash('sha256').update(canonical(contentProjection(record))).digest('hex');
}

export function sourceRef(record: SourceRecord, section: ImportSection, index: number): string {
  const sourceIds = Array.isArray(record.source_ids) ? record.source_ids.filter((value): value is string => typeof value === 'string').sort() : [];
  const seed = sourceIds.join(':') || text(record.id) || text(record.__sourceKey) || `${index}:${sourceDigest(record)}`;
  return `${section.toLowerCase()}-${createHash('sha256').update(seed).digest('hex').slice(0, 24)}`;
}

// Legacy VR exports combine the prompt and options in an OCR capture. Only
// accept an unbroken option block that agrees with both review snapshots.
// This establishes structural eligibility only. A separate, digest-bound
// review is still required for every question in the passage.
function normalizeVrCapture(question: SourceRecord, passageSize: number): SourceRecord {
  if (passageSize !== 4 || question.section !== 'VR' || question.format !== undefined
    || question.choices !== undefined || question.prompt_or_combined_text !== undefined
    || question.explanation_read !== undefined || question.check !== undefined
    || !text(question.id) || !text(question.explanation) || question.explanation_status !== 'captured'
    || question.last_explanation_issue || question.last_review_error || question.explanation_candidates) return question;
  const answer = question.review_answer;
  const explanation = question.explanation_review;
  const label = text(question.correct_answer);
  if (!object(answer) || !object(explanation) || answer.status !== 'verified'
    || explanation.status !== 'captured' || explanation.answer_status !== 'verified'
    || explanation.check_answer_match || explanation.option_order_changed
    || !/^[A-D]$/.test(label) || answer.matched_original_label !== label
    || explanation.original_label !== label || answer.review_label !== label || explanation.review_label !== label) return question;

  const lines = text(question.question_and_options).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const option = /^(?:[O0©]\s*)?([A-D])\.[ \t]+(.+)$/;
  const first = lines.findIndex((line) => option.test(line));
  if (first < 1 || lines.slice(0, first).some((line) => /^(?:[O0©]\s*)?[A-D]\./.test(line))) return question;
  const choices: Record<string, string> = {};
  const options = lines.slice(first);
  if (options.length !== 3 && options.length !== 4) return question;
  for (const [index, line] of options.entries()) {
    const match = option.exec(line);
    if (!match || match[1] !== 'ABCD'[index] || /^[_|—]/.test(match[2])) return question;
    choices[match[1]] = match[2];
  }
  if (!choices[label] || choices[label] !== question.correct_answer_text || choices[label] !== answer.option_text) return question;
  const tfct = options.length === 3;
  if (tfct && Object.values(choices).map(canonicalTfctAnswer).join('|') !== "True|False|Can't Tell") return question;
  return {
    ...question,
    prompt_or_combined_text: lines.slice(0, first).join('\n'),
    format: tfct ? 'true_false_cant_tell' : 'single_choice',
    choices,
    correct_answer: tfct ? canonicalTfctAnswer(choices[label]) : label,
    // Bind edits to the original capture and review metadata to the same
    // digest as the normalized fields. No raw review metadata reaches the UI.
    explanation_read: { status: 'captured', capture: question.question_and_options, label, answer, explanation },
    check: [],
  };
}

export function recordsFromRoot(root: unknown): SourceRecord[] {
  if (Array.isArray(root)) return root.filter(object) as SourceRecord[];
  if (!object(root)) return [];
  if (Array.isArray(root.passages)) {
    return root.passages.flatMap((passage) => {
      if (!object(passage) || !Array.isArray(passage.questions)) return [];
      const passageText = text(passage.passage);
      const explicitPassageId = text(passage.id) || text(passage.passage_id) || text(passage.source_id);
      const groupSeed = explicitPassageId ? `id:${explicitPassageId}` : passageText ? `text:${passageText}` : '';
      const groupId = groupSeed ? `vrg-${createHash('sha256').update(groupSeed).digest('hex').slice(0, 24)}` : '';
      const questions = passage.questions;
      return questions.map((value) => {
        // A malformed member must invalidate its group, not silently disappear.
        const question = object(value) ? normalizeVrCapture(value, questions.length) : {};
        return {
          ...question,
          group_id: groupId,
          stimulus: passageText,
          prompt_or_combined_text: text(question.prompt_or_combined_text) || text(question.question_and_options),
          source_ids: Array.isArray(question.source_ids) ? question.source_ids : [text(question.id)].filter(Boolean),
        };
      });
    });
  }
  return Object.entries(root).filter(([, value]) => object(value)).map(([key, value]) => ({ ...(value as SourceRecord), __sourceKey: key }));
}

export function sourceImages(record: SourceRecord): Array<{ reviewKey: string; path: string; view?: string }> {
  if (!Array.isArray(record.images)) return [];
  return record.images.flatMap((entry, index) => object(entry) && text(entry.path) ? [{
    reviewKey: `asset-${String(index + 1).padStart(2, '0')}`,
    path: text(entry.path),
    view: text(entry.view) || undefined,
  }] : []);
}

function questionTableEntry(record: SourceRecord): Record<string, unknown> | undefined {
  if (!Array.isArray(record.tables)) return undefined;
  return record.tables.find((value) => object(value) && text(value.location).toLowerCase() === 'question') as Record<string, unknown> | undefined;
}

function questionTableCount(record: SourceRecord): number {
  return Array.isArray(record.tables)
    ? record.tables.filter((value) => object(value) && text(value.location).toLowerCase() === 'question').length
    : 0;
}

function hasUnsupportedTableLocation(record: SourceRecord): boolean {
  return Array.isArray(record.tables)
    && record.tables.some((value) => object(value) && !['question', 'explanation'].includes(text(value.location).toLowerCase()));
}

function hasExplanationTable(record: SourceRecord): boolean {
  return Array.isArray(record.tables) && record.tables.some((value) => object(value) && text(value.location).toLowerCase() === 'explanation');
}

export function hasQuestionTable(record: SourceRecord): boolean {
  return Boolean(questionTableEntry(record));
}

export function questionTable(record: SourceRecord): ImportedQuestion['table'] | undefined {
  const table = questionTableEntry(record);
  if (!table || !Array.isArray(table.rows)) return undefined;
  const rows = table.rows.map((row) => Array.isArray(row)
    ? row.map((cell) => object(cell) ? text(cell.text) : text(cell))
    : []);
  if (rows.length < 2) return undefined;
  const [columns, ...body] = rows;
  if (!columns.length || columns.some((column) => !column)) return undefined;
  if (!body.length || body.some((row) => row.length !== columns.length || row.some((cell) => !cell))) return undefined;
  const caption = text(table.caption) || text(table.title) || text(table.name) || text(record.prompt_or_combined_text);
  if (!caption) return undefined;
  return { caption, columns, rows: body };
}

export function hasQuestionVisual(record: SourceRecord): boolean {
  return Array.isArray(record.visuals) && record.visuals.some((visual) => object(visual) && text(visual.location).toLowerCase() === 'question');
}

export function hasExplanationVisual(record: SourceRecord): boolean {
  return Array.isArray(record.visuals) && record.visuals.some((visual) => object(visual) && text(visual.location).toLowerCase() === 'explanation');
}

export function resolveSourceAsset(path: string, assetsRoot: string): string | null {
  if (!existsSync(assetsRoot)) return null;
  const root = realpathSync(resolve(assetsRoot));
  const candidate = isAbsolute(path) ? resolve(path) : resolve(root, path);
  if (!existsSync(candidate)) return null;
  const realCandidate = realpathSync(candidate);
  const fromRoot = relative(root, realCandidate);
  if (fromRoot === '..' || fromRoot.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(fromRoot)) return null;
  return statSync(realCandidate).isFile() ? realCandidate : null;
}

export function sourceAssetDigest(path: string, assetsRoot: string): string | null {
  const resolved = resolveSourceAsset(path, assetsRoot);
  return resolved ? createHash('sha256').update(readFileSync(resolved)).digest('hex') : null;
}

export function assertOutputWithin(base: string, target: string, trustedRoot = base): string {
  const resolvedTrustedRoot = resolve(trustedRoot);
  const resolvedBase = resolve(base);
  const baseFromRoot = relative(resolvedTrustedRoot, resolvedBase);
  if (baseFromRoot === '..' || baseFromRoot.startsWith(`..${sep}`) || isAbsolute(baseFromRoot)) {
    throw new Error(`Output base must stay inside trusted root ${resolvedTrustedRoot}`);
  }
  let current = resolvedTrustedRoot;
  for (const component of baseFromRoot.split(sep).filter(Boolean)) {
    current = resolve(current, component);
    if (existsSync(current) && lstatSync(current).isSymbolicLink()) {
      throw new Error(`Output path component must not be a symbolic link: ${current}`);
    }
  }
  mkdirSync(resolvedBase, { recursive: true });
  current = resolvedTrustedRoot;
  for (const component of baseFromRoot.split(sep).filter(Boolean)) {
    current = resolve(current, component);
    if (lstatSync(current).isSymbolicLink()) {
      throw new Error(`Output path component must not be a symbolic link: ${current}`);
    }
  }
  const realBase = realpathSync(resolvedBase);
  const resolvedTarget = resolve(target);
  const lexical = relative(resolvedBase, resolvedTarget);
  if (!lexical || lexical === '..' || lexical.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(lexical)) {
    throw new Error(`Output must stay inside ${resolvedBase}`);
  }
  let ancestor = resolvedTarget;
  while (!existsSync(ancestor) && dirname(ancestor) !== ancestor) ancestor = dirname(ancestor);
  const realAncestor = realpathSync(ancestor);
  const physical = relative(realBase, realAncestor);
  if (physical === '..' || physical.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(physical)) {
    throw new Error(`Output parent resolves outside ${resolvedBase}`);
  }
  return resolvedTarget;
}

// Source flags can disqualify a record. Positive flags never replace the separate
// digest-bound validation manifest required by importSource.
function sourceReviewIssues(record: SourceRecord, choice?: [string, string]): string[] {
  const reasons: string[] = [];
  if (Object.hasOwn(record, 'complete') && record.complete !== true) reasons.push('source-not-complete');
  if (Object.hasOwn(record, 'validated') && record.validated !== true) reasons.push('source-not-validated');
  const answer = record.review_answer;
  const explanation = record.explanation_review;
  const read = record.explanation_read;
  const hasStatus = (value: unknown, expected: string) => text(value).toLowerCase() === expected;
  if ((Object.hasOwn(record, 'answer_status') && !hasStatus(record.answer_status, 'verified'))
    || (answer !== undefined && (!object(answer) || !hasStatus(answer.status, 'verified')))
    || (object(read) && Object.hasOwn(read, 'answer_status') && !hasStatus(read.answer_status, 'verified'))
    || (object(explanation) && !hasStatus(explanation.answer_status, 'verified'))) reasons.push('unverified-answer');
  if ((Object.hasOwn(record, 'explanation_status') && !hasStatus(record.explanation_status, 'captured'))
    || (explanation !== undefined && (!object(explanation) || !hasStatus(explanation.status, 'captured')))) reasons.push('incomplete-explanation');
  if (record.last_review_error || record.last_explanation_issue || record.explanation_candidates
    || (object(explanation) && (explanation.check_answer_match || explanation.option_order_changed))) reasons.push('outstanding-source-checks');
  if (choice) {
    const [label, value] = choice;
    const matchesText = (candidate: unknown) => text(record.format) === 'true_false_cant_tell'
      ? canonicalTfctAnswer(candidate) === canonicalTfctAnswer(value) : text(candidate) === value;
    if ((Object.hasOwn(record, 'correct_answer_text') && !matchesText(record.correct_answer_text))
      || (object(answer) && Object.hasOwn(answer, 'option_text') && !matchesText(answer.option_text))) reasons.push('conflicting-answer-text');
    const hasConflictingLabel = (review: unknown, keys: string[]) => object(review)
      && keys.some((key) => Object.hasOwn(review, key) && text(review[key]).toUpperCase() !== label);
    if (hasConflictingLabel(answer, ['matched_original_label', 'review_label'])
      || hasConflictingLabel(explanation, ['original_label', 'review_label'])) reasons.push('conflicting-answer-label');
  }
  return reasons;
}

export function auditRecord(record: SourceRecord, section: ImportSection, index: number, assetsRoot?: string): AuditRecord {
  const reasons: string[] = [];
  const format = text(record.format);
  const prompt = text(record.prompt_or_combined_text);
  const explanation = text(record.explanation);
  const checks = Array.isArray(record.check) ? record.check : null;
  const answer = record.correct_answer;
  const choices = choiceEntries(record);
  const statements = Array.isArray(record.statements) ? record.statements.filter(object) : [];
  const images = sourceImages(record);
  const questionVisual = hasQuestionVisual(record);
  const explanationVisual = hasExplanationVisual(record);
  const hasQuestionMedia = images.length > 0 || questionVisual || explanationVisual;
  const malformedImages = record.images !== undefined && record.images !== null
    && (!Array.isArray(record.images) || record.images.some((image) => !object(image) || !text(image.path)));
  const malformedTables = record.tables !== undefined && record.tables !== null
    && (!Array.isArray(record.tables) || record.tables.some((table) => !object(table)));
  const unsupportedVisuals = record.visuals !== undefined && record.visuals !== null
    && (!Array.isArray(record.visuals) || record.visuals.some((visual) => !object(visual) || !['question', 'explanation'].includes(text(visual.location).toLowerCase())));

  if (text(record.section) !== section) reasons.push('section-mismatch');
  if (!['single_choice', 'five_yes_no', 'true_false_cant_tell'].includes(format)) reasons.push('unsupported-format');
  if ((format === 'five_yes_no' && section !== 'DM') || (format === 'true_false_cant_tell' && section !== 'VR')) reasons.push('section-format-mismatch');
  if (section === 'VR') {
    if (!/^vrg-[a-f0-9]{24}$/.test(text(record.group_id))) reasons.push(text(record.group_id) ? 'invalid-vr-passage-group' : 'missing-vr-passage-group');
    if (!text(record.stimulus)) reasons.push('missing-vr-stimulus');
  }
  if (!prompt) reasons.push('missing-prompt');
  if (!explanation || !object(record.explanation_read) || record.explanation_read.status !== 'captured') reasons.push('missing-captured-explanation');
  if (!checks || checks.length > 0) reasons.push('outstanding-source-checks');
  if (malformedImages) reasons.push('malformed-image-reference');
  if (malformedTables) reasons.push('malformed-table-data');
  if (hasUnsupportedTableLocation(record)) reasons.push('unsupported-table-location');
  if (unsupportedVisuals) reasons.push('unsupported-visual-location');
  if (questionTableCount(record) > 1) reasons.push('unsupported-multiple-question-tables');
  if (hasQuestionTable(record) && !questionTable(record)) reasons.push('incomplete-question-table');
  if (hasExplanationTable(record)) reasons.push('unsupported-explanation-table');
  if (questionVisual && !images.length) reasons.push('question-visual-missing-render-asset');
  if (explanationVisual && !images.length) reasons.push('explanation-visual-missing-render-asset');
  if (format === 'single_choice' || format === 'true_false_cant_tell') {
    const raw = record.choices;
    if ((Array.isArray(raw) && raw.length !== choices.length)
      || (object(raw) && Object.entries(raw).some(([key, value]) => !text(key) || key !== key.trim() || !text(value)))) {
      reasons.push('malformed-choice');
    }
    if (new Set(choices.map(([, value]) => value)).size !== choices.length) reasons.push('duplicate-choice-text');
    if (new Set(choices.map(([id]) => id)).size !== choices.length) reasons.push('duplicate-choice-id');
  }
  let resolvedChoice: [string, string] | undefined;
  if (format === 'five_yes_no') {
    const completeStatements = Array.isArray(record.statements) && record.statements.length === 5
      && statements.length === 5 && statements.every((statement) => text(statement.statement) && ['yes', 'no'].includes(text(statement.answer).toLowerCase()));
    if (!completeStatements) reasons.push('incomplete-five-statement-answer');
    const statementTexts = statements.map((statement) => text(statement.statement).replace(/\s+/g, ' '));
    if (new Set(statementTexts).size !== statementTexts.length) reasons.push('duplicate-statement-text');
  } else if (format === 'true_false_cant_tell') {
    const canonicalAnswer = canonicalTfctAnswer(answer);
    const canonicalChoices = choices.map(([, choice]) => canonicalTfctAnswer(choice));
    const expectedTfctChoices: string[] = ['True', 'False', "Can't Tell"];
    if (!canonicalAnswer) reasons.push('invalid-tfct-answer');
    else resolvedChoice = choices.find(([, choice]) => canonicalTfctAnswer(choice) === canonicalAnswer);
    if (canonicalChoices.length !== 3 || canonicalChoices.some((choice) => !choice) || new Set(canonicalChoices).size !== 3
      || !expectedTfctChoices.every((choice) => canonicalChoices.includes(choice as typeof canonicalChoices[number]))) {
      reasons.push('invalid-tfct-options');
    }
  } else {
    const rawAnswer = text(answer);
    const directMatches = choices.filter(([id]) => id === rawAnswer.toUpperCase());
    const textMatches = choices.filter(([, choice]) => choice === rawAnswer);
    const answerMatches = directMatches.length || textMatches.length;
    if (!rawAnswer || choices.length < 2) reasons.push('incomplete-single-choice-answer');
    else if (answerMatches !== 1) reasons.push(answerMatches > 1 ? 'ambiguous-answer-mapping' : 'answer-not-mapped-to-choice');
    else resolvedChoice = directMatches[0] ?? textMatches[0];
  }
  reasons.push(...sourceReviewIssues(record, resolvedChoice));

  if (images.length && !assetsRoot) reasons.push('assets-root-required');
  if (images.some((image) => !['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(extname(image.path).toLowerCase()))) reasons.push('unsupported-asset-type');
  if (assetsRoot && images.some((image) => !resolveSourceAsset(image.path, assetsRoot))) reasons.push('missing-or-unsafe-asset');

  return {
    sourceRef: sourceRef(record, section, index),
    sourceDigest: sourceDigest(record),
    eligible: reasons.length === 0,
    reasons: [...new Set(reasons)],
    hasQuestionMedia,
    assets: images.map((image) => ({
      reviewKey: image.reviewKey,
      sourcePath: image.path,
      contentDigest: assetsRoot ? sourceAssetDigest(image.path, assetsRoot) ?? '' : '',
    })),
  };
}

export function auditSource(root: unknown, section: ImportSection, assetsRoot?: string): AuditRecord[] {
  const records = recordsFromRoot(root);
  const audits = records.map((record, index) => auditRecord(record, section, index, assetsRoot));
  if (section !== 'VR') return audits;
  const stimuliByGroup = new Map<string, Set<string>>();
  const seenRefs = new Set<string>();
  const duplicateRefs = new Set<string>();
  const incompleteGroups = new Set<string>();
  records.forEach((record, index) => {
    const groupId = text(record.group_id);
    if (!groupId) return;
    const audit = audits[index];
    if (!audit.eligible) incompleteGroups.add(groupId);
    if (seenRefs.has(audit.sourceRef)) duplicateRefs.add(audit.sourceRef);
    seenRefs.add(audit.sourceRef);
    const stimuli = stimuliByGroup.get(groupId) ?? new Set<string>();
    stimuli.add(text(record.stimulus));
    stimuliByGroup.set(groupId, stimuli);
  });
  records.forEach((record, index) => {
    const groupId = text(record.group_id);
    const audit = audits[index];
    if ((stimuliByGroup.get(groupId)?.size ?? 0) > 1) audit.reasons.push('inconsistent-passage-group');
    if (duplicateRefs.has(audit.sourceRef)) {
      audit.reasons.push('duplicate-source-ref');
      incompleteGroups.add(groupId);
    }
    audit.eligible = audit.reasons.length === 0;
  });
  records.forEach((record, index) => {
    const audit = audits[index];
    if (audit.eligible && incompleteGroups.has(text(record.group_id))) {
      audit.eligible = false;
      audit.reasons.push('incomplete-vr-passage');
    }
  });
  return audits;
}

function canonicalTfctAnswer(value: unknown): 'True' | 'False' | "Can't Tell" | '' {
  const normalized = text(value).replaceAll('’', "'").toLowerCase();
  if (normalized === 'true') return 'True';
  if (normalized === 'false') return 'False';
  if (normalized === "can't tell") return "Can't Tell";
  return '';
}

export function candidateManifest(records: AuditRecord[], section: ImportSection): ValidationManifest {
  return {
    schemaVersion: 2,
    section,
    entries: Object.fromEntries(records.filter((record) => record.eligible).map((record) => [record.sourceRef, {
      validated: false as const,
      sourceDigest: record.sourceDigest,
      mediaReviewed: false as const,
      assetReviews: Object.fromEntries(record.assets.map((asset) => [asset.reviewKey, {
        sourcePath: asset.sourcePath,
        contentDigest: asset.contentDigest,
        mediaReviewed: false,
        role: 'source-capture' as const,
      }])),
      note: record.hasQuestionMedia ? 'Question media requires explicit review before import.' : '',
    }])),
  };
}

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

export function resolveAuditCliOutput(repositoryRoot: string, output: string): string {
  return assertOutputWithin(resolve(repositoryRoot, 'data/imported'), output, repositoryRoot);
}

function runCli() {
  const source = argument('--source');
  const section = argument('--section') as ImportSection | undefined;
  const assetsRoot = argument('--assets-root');
  const output = argument('--output');
  if (!source || !section || !output || !['VR', 'DM', 'QR'].includes(section)) throw new Error('Usage: validate.ts --source FILE --section VR|DM|QR --assets-root DIR --output FILE');
  const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const safeOutput = resolveAuditCliOutput(repositoryRoot, output);
  const root: unknown = JSON.parse(readFileSync(source, 'utf8'));
  const records = auditSource(root, section, assetsRoot);
  resolveAuditCliOutput(repositoryRoot, safeOutput);
  mkdirSync(dirname(safeOutput), { recursive: true });
  resolveAuditCliOutput(repositoryRoot, safeOutput);
  writeFileSync(safeOutput, `${JSON.stringify(candidateManifest(records, section), null, 2)}\n`, { flag: 'wx' });
  const eligible = records.filter((record) => record.eligible).length;
  process.stdout.write(`Audited ${records.length} records: ${eligible} eligible candidates, ${records.length - eligible} excluded. No records were marked validated.\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runCli();
