import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AuditRecord, ImportedQuestion, ImportSection, SourceRecord, ValidationManifest } from './contract.js';
import { parseImportJson } from './contract.js';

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

// Exact option IDs are authoritative. A case-normalised fallback must not
// silently choose a different option when the same letter is displayed.
export function singleChoiceMatches(choices: Array<[string, string]>, answer: string) {
  const exact = choices.filter(([id]) => id === answer);
  if (exact.length) return exact;
  const label = answer.toUpperCase();
  if (!choices.some(([id]) => id === label)) return choices.filter(([, value]) => value === answer);
  return choices.filter(([id, value]) => id === label || value.toUpperCase() === label);
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (object(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

// Keep the manifest digest and review checks tied to the same evidence.
const unresolvedReviewKeys = [
  'last_review_error', 'last_explanation_issue', 'explanation_candidates', 'check_answer_match', 'option_order_changed',
] as const;
const sourceDecisionKeys = ['complete', 'validated', 'mediaReviewed', 'answer_status', 'explanation_status', 'explanation_source',
  'review_answer', 'explanation_review', ...unresolvedReviewKeys] as const;

function contentProjection(record: SourceRecord) {
  const keys = ['section', 'format', 'group_id', 'stimulus', 'prompt_or_combined_text', 'choices', 'statements', 'correct_answer', 'explanation', 'explanation_read', 'suggested_topics', 'tables', 'visuals', 'images', 'check'];
  // Bind optional source evidence without changing digests for records that never had it.
  const reviewKeys = [...sourceDecisionKeys, 'correct_answer_text', 'renderer'];
  if (text(record.section) === 'VR') reviewKeys.push('__passageReview', '__passageMembers');
  if (text(record.section) === 'QR' && isQrUnit(record)) reviewKeys.push('__unitMembers');
  keys.push(...reviewKeys.filter((key) => Object.hasOwn(record, key)));
  return Object.fromEntries(keys.map((key) => [key, record[key]]));
}

function sourceIdentity(record: SourceRecord) {
  const provided = record.source_ids;
  const ids = Array.isArray(provided) ? provided.filter((id): id is string => typeof id === 'string').sort() : [];
  const malformed = Object.hasOwn(record, 'source_ids') && (!Array.isArray(provided)
    || !ids.length || ids.length !== provided.length || new Set(ids).size !== ids.length
    || ids.some(id => !id || id.trim() !== id));
  const fallback = text(record.id) || text(record.__sourceKey);
  if (!ids.length && fallback) ids.push(fallback);
  // Simple IDs retain their original bindings. A delimiter or multiple
  // components require a new structured identity and a fresh approval.
  const structured = ids.length > 1 || ids[0]?.includes(':');
  return { ids, structured, malformed };
}

export function sourceDigest(record: SourceRecord): string {
  const { ids, structured } = sourceIdentity(record);
  const content = contentProjection(record);
  return createHash('sha256').update(canonical(structured ? { ids, content } : content)).digest('hex');
}

export function sourceRef(record: SourceRecord, section: ImportSection, index: number): string {
  const { ids, structured } = sourceIdentity(record);
  const seed = structured ? 'ids:' + canonical(ids) : ids[0] || `${index}:${sourceDigest(record)}`;
  return `${section.toLowerCase()}-${createHash('sha256').update(seed).digest('hex').slice(0, 24)}`;
}

// Legacy VR exports combine the prompt and options in an OCR capture. Only
// accept an unbroken option block that agrees with both review snapshots.
// This establishes structural eligibility only. A separate, digest-bound
// review is still required for every question in the passage.
function normalizeVrCapture(question: SourceRecord): SourceRecord {
  if (question.section !== 'VR' || question.format !== undefined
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

// A flattened export contains both the reviewed OCR block and its parsed
// fields. Replay that same parser after a JSON round trip, when the two
// copies can change independently. Ordinary normalized rows have no block.
function agreesWithVrCapture(row: SourceRecord): boolean {
  const read = row.explanation_read;
  if (!object(read) || !Object.hasOwn(read, 'capture')) {
    // A reviewed OCR export must have both the saved block and the review
    // fields that bind it to the normalized choices. Removing the block must
    // not silently turn the remaining snapshot into a plain normalized row.
    return !Object.hasOwn(row, 'question_and_options')
      && !(object(read) && ['label', 'answer', 'explanation'].some(key => Object.hasOwn(read, key)));
  }
  if (Object.hasOwn(row, 'question_and_options') && row.question_and_options !== read.capture) return false;
  const parsed = normalizeVrCapture({
    id: row.id, section: row.section, question_and_options: read.capture,
    correct_answer: read.label, correct_answer_text: row.correct_answer_text,
    explanation: row.explanation, explanation_status: row.explanation_status,
    review_answer: read.answer, explanation_review: read.explanation,
  });
  return parsed.choices !== undefined && parsed.format === row.format
    && parsed.prompt_or_combined_text === row.prompt_or_combined_text
    && parsed.correct_answer === row.correct_answer && canonical(parsed.choices) === canonical(row.choices)
    && canonical(read.answer) === canonical(row.review_answer)
    && canonical(read.explanation) === canonical(row.explanation_review);
}

// Only question-level media can be mapped to per-asset approvals. Empty
// containers carry no content, but a malformed or nonempty one must not vanish.
const mediaKeys = ['images', 'visuals', 'tables'] as const;

function hasNestedMedia(value: SourceRecord): boolean {
  return mediaKeys.some(key => value[key] != null && (!Array.isArray(value[key]) || value[key].length > 0));
}

function flattenSource(root: unknown): SourceRecord[] {
  // Keep each source position in the audit, even if there is no usable row.
  if (Array.isArray(root)) return Array.from(root, row => object(row) ? row : { __malformedSourceRecord: true });
  if (!object(root)) return [];
  if (Array.isArray(root.passages)) {
    return root.passages.flatMap((entry): SourceRecord[] => {
      const passage = object(entry) ? entry : {};
      const passageText = text(passage.passage);
      const explicitPassageId = text(passage.id) || text(passage.passage_id) || text(passage.source_id);
      const groupSeed = explicitPassageId ? `id:${explicitPassageId}` : passageText ? `text:${passageText}` : '';
      const groupId = groupSeed ? `vrg-${createHash('sha256').update(groupSeed).digest('hex').slice(0, 24)}` : '';
      const questions = Array.isArray(passage.questions) ? passage.questions : [];
      const decisions = [...sourceDecisionKeys, 'explanation_read', 'check', 'section', 'format', 'renderer',
        ...(hasNestedMedia(passage) ? mediaKeys : [])].filter(key => Object.hasOwn(passage, key));
      const review = Object.fromEntries(decisions.map(key => [key, passage[key]]));
      // An empty revision can withdraw a previously approved passage. Keep
      // one exclusion with its group and decisions so the audit sees both.
      if (!questions.length) return [{
        section: 'VR', group_id: groupId, stimulus: passageText, __passageReview: review, __partialVrPassage: true,
      }];
      return Array.from(questions, (value) => {
        // A malformed member must invalidate its group, not silently disappear.
        const question = object(value) ? (questions.length === 4 ? normalizeVrCapture(value) : value) : { __malformedSourceRecord: true };
        // Two partial source passages must never combine into one complete group.
        const conflict = (Object.hasOwn(question, 'stimulus') && text(question.stimulus) !== passageText)
          || (decisions.length > 0 && Object.hasOwn(question, '__passageReview')
            && canonical(question.__passageReview) !== canonical(review))
          || (Object.hasOwn(question, 'group_id') && (!text(question.group_id)
            || ![groupId, explicitPassageId].includes(text(question.group_id))));
        return {
          ...question,
          ...(questions.length !== 4 ? { __partialVrPassage: true } : {}),
          ...(conflict ? { __conflictingVrPassage: true } : {}),
          ...(decisions.length ? { __passageReview: review } : {}),
          group_id: groupId,
          stimulus: passageText,
          prompt_or_combined_text: text(question.prompt_or_combined_text) || text(question.question_and_options),
          ...(!Object.hasOwn(question, 'source_ids') && text(question.id) ? { source_ids: [text(question.id)] } : {}),
        };
      });
    });
  }
  return Object.entries(root).map(([key, value]) => ({
    ...(object(value) ? value : { __malformedSourceRecord: true }), __sourceKey: key,
  }));
}

// Only the explicitly versioned group namespace denotes a complete shared
// unit. Legacy extraction session IDs must never become practice units.
export function isQrUnit(record: SourceRecord) {
  return record.section === 'QR' && text(record.group_id).startsWith('qrg-');
}

export function recordsFromRoot(root: unknown): SourceRecord[] {
  const groups = new Map<string, SourceRecord[]>();
  const records = flattenSource(root).map(record => {
    if ((text(record.section) !== 'VR' && !isQrUnit(record)) || !text(record.group_id)) return record;
    // Rebuild membership from this export even when a previously flattened
    // record is supplied. Never mutate a caller's source or trust its roster.
    const row = { ...record };
    delete row.__passageMembers;
    delete row.__unitMembers;
    const id = row.section + ':' + text(row.group_id);
    const members = groups.get(id) ?? [];
    members.push(row);
    groups.set(id, members);
    return row;
  });
  for (const group of groups.values()) {
    // A reviewed capture establishes one question, not its siblings. Bind
    // both formats to these four source references regardless of row order.
    const qr = isQrUnit(group[0]);
    const refs = group.map((row, index) => sourceRef(row, qr ? 'QR' : 'VR', index));
    if (!qr) refs.sort();
    const roster = createHash('sha256').update(canonical(refs)).digest('hex');
    for (const row of group) row[qr ? '__unitMembers' : '__passageMembers'] = roster;
  }
  return records;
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

function tableCellText(cell: unknown): string {
  if (!object(cell)) return text(cell);
  if (hasNestedMedia(cell)) return '';
  // Imported tables contain plain rectangular rows. Flattening merged cells
  // would move values under different headers, even when row lengths agree.
  if (['rowSpan', 'rowspan', 'colSpan', 'colspan'].some(key =>
    Object.hasOwn(cell, key) && cell[key] !== 1 && text(cell[key]) !== '1')) return '';
  return text(cell.text);
}

export function questionTable(record: SourceRecord): ImportedQuestion['table'] | undefined {
  const table = questionTableEntry(record);
  if (!table || !Array.isArray(table.rows)) return undefined;
  // This adapter expects a header row followed by body rows. A separate
  // column declaration would otherwise shift a data row into the header.
  if (Object.hasOwn(table, 'columns') || Object.hasOwn(table, 'headers') || hasNestedMedia(table)) return undefined;
  if (['caption', 'title', 'name'].some(key => table[key] != null && typeof table[key] !== 'string')) return undefined;
  const rows = table.rows.map((row) => Array.isArray(row) ? row.map(tableCellText) : []);
  if (rows.length < 2) return undefined;
  const [columns, ...body] = rows;
  if (!columns.length || columns.some((column) => !displayText(column))) return undefined;
  if (!body.length || body.some((row) => row.length !== columns.length || row.some((cell) => !displayText(cell)))) return undefined;
  const caption = text(table.caption) || text(table.title) || text(table.name) || text(record.prompt_or_combined_text);
  if (!displayText(caption)) return undefined;
  return { caption, columns, rows: body };
}

export function hasQuestionVisual(record: SourceRecord): boolean {
  return Array.isArray(record.visuals) && record.visuals.some((visual) => object(visual) && text(visual.location).toLowerCase() === 'question');
}

export function hasExplanationVisual(record: SourceRecord): boolean {
  return Array.isArray(record.visuals) && record.visuals.some((visual) => object(visual) && text(visual.location).toLowerCase() === 'explanation');
}

export function supportedAssetType(path: string): boolean {
  return ['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(extname(path).toLowerCase());
}

export function resolveSourceAsset(path: string, assetsRoot: string): string | null {
  if (!existsSync(assetsRoot)) return null;
  const root = realpathSync(resolve(assetsRoot));
  const candidate = isAbsolute(path) ? resolve(path) : resolve(root, path);
  if (!existsSync(candidate)) return null;
  const realCandidate = realpathSync(candidate);
  const fromRoot = relative(root, realCandidate);
  if (fromRoot === '..' || fromRoot.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(fromRoot)) return null;
  const info = statSync(realCandidate);
  return info.isFile() && info.size > 0 ? realCandidate : null;
}

export function sourceAssetDigest(path: string, assetsRoot: string): string | null {
  const resolved = resolveSourceAsset(path, assetsRoot);
  return resolved && supportedAssetType(path) && supportedAssetType(resolved)
    ? createHash('sha256').update(readFileSync(resolved)).digest('hex') : null;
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

// Older captures omit this field. When supplied, only the two sources the
// review screen can display and verify may be used for scored practice.
export function unsupportedExplanationSource(record: SourceRecord): boolean {
  return Object.hasOwn(record, 'explanation_source')
    && record.explanation_source !== 'official' && record.explanation_source !== 'review';
}

// Source flags can disqualify a record. Positive flags never replace the separate
// digest-bound validation manifest required by importSource.
function sourceReviewIssues(record: SourceRecord, choice?: [string, string], scope: 'question' | 'passage' | 'component' = 'question'): string[] {
  const reasons: string[] = [];
  const passage = record.__passageReview;
  if (scope === 'question' && text(record.section) === 'VR' && passage !== undefined) {
    if (object(passage)) reasons.push(...sourceReviewIssues(passage, undefined, 'passage'));
    else reasons.push('passage-not-validated');
  }
  const answer = record.review_answer;
  const explanation = record.explanation_review;
  const read = record.explanation_read;
  const hasStatus = (value: unknown, expected: string) => text(value).toLowerCase() === expected;
  // A captured snapshot can still explicitly withdraw approval. Inspect each
  // supported evidence object before retaining only its renderable values.
  for (const evidence of [record, answer, explanation, read]) {
    if (!object(evidence)) continue;
    const shared = evidence === record && scope === 'passage';
    // The private viewer can hide the whole explanation of a pending row.
    // A nested decision would disappear during conversion, so check it here.
    if (scope !== 'question' || evidence !== record) {
      if (hasNestedMedia(evidence)) reasons.push(shared ? 'unmapped-passage-media' : 'unmapped-nested-media');
      if (unsupportedExplanationSource(evidence)) reasons.push('unsupported-explanation-source');
    }
    if (Object.hasOwn(evidence, 'complete') && evidence.complete !== true) reasons.push(shared ? 'passage-not-complete' : 'source-not-complete');
    if (Object.hasOwn(evidence, 'validated') && evidence.validated !== true) reasons.push(shared ? 'passage-not-validated' : 'source-not-validated');
    if (Object.hasOwn(evidence, 'mediaReviewed') && evidence.mediaReviewed !== true) reasons.push('source-media-not-reviewed');
    if (Object.hasOwn(evidence, 'answer_status') && !hasStatus(evidence.answer_status, 'verified')) reasons.push('unverified-answer');
    if (Object.hasOwn(evidence, 'explanation_status') && !hasStatus(evidence.explanation_status, 'captured')) reasons.push('incomplete-explanation');
    if (unresolvedReviewKeys.some(key => evidence[key])
      || (Object.hasOwn(evidence, 'check') && (!Array.isArray(evidence.check) || evidence.check.length > 0))) {
      reasons.push('outstanding-source-checks');
    }
  }
  if ((answer !== undefined && (!object(answer) || !hasStatus(answer.status, 'verified')))
    || (object(explanation) && !hasStatus(explanation.answer_status, 'verified'))) reasons.push('unverified-answer');
  if (explanation !== undefined && (!object(explanation) || !hasStatus(explanation.status, 'captured'))) reasons.push('incomplete-explanation');
  if (read !== undefined && (!object(read) || !hasStatus(read.status, 'captured'))) reasons.push('incomplete-explanation');
  if (choice) {
    const [label, value] = choice;
    const matchesText = (candidate: unknown) => text(record.format) === 'true_false_cant_tell'
      ? canonicalTfctAnswer(candidate) === canonicalTfctAnswer(value) : text(candidate) === value;
    if (Object.hasOwn(record, 'correct_answer_text') && !matchesText(record.correct_answer_text)) reasons.push('conflicting-answer-text');
    for (const snapshot of [answer, explanation, read]) {
      if (!object(snapshot)) continue;
      if (['option_text', 'correct_answer_text'].some(key => Object.hasOwn(snapshot, key) && !matchesText(snapshot[key]))) {
        reasons.push('conflicting-answer-text');
      }
      if (['matched_original_label', 'original_label', 'review_label'].some(key =>
        Object.hasOwn(snapshot, key) && text(snapshot[key]).toUpperCase() !== label)) reasons.push('conflicting-answer-label');
    }
  }
  return reasons;
}

// Optional declarations can veto the derived renderer. They may never
// override the answer format or turn an incomplete table into a valid one.
export function rendererFor(format: string, hasTable: boolean): ImportedQuestion['renderer'] {
  if (format === 'five_yes_no') return 'yesno';
  if (format === 'true_false_cant_tell') return 'tfct';
  return hasTable ? 'table' : 'single';
}

export function auditRecord(record: SourceRecord, section: ImportSection, index: number, assetsRoot?: string): AuditRecord {
  const reasons: string[] = [];
  if (record.__malformedSourceRecord) reasons.push('malformed-source-record');
  const format = text(record.format);
  const prompt = text(record.prompt_or_combined_text);
  const explanation = text(record.explanation);
  const answer = record.correct_answer;
  const choices = choiceEntries(record);
  const statements = Array.isArray(record.statements) ? record.statements.filter(object) : [];
  const images = sourceImages(record);
  const questionVisual = hasQuestionVisual(record);
  const explanationVisual = hasExplanationVisual(record);
  const hasQuestionMedia = images.length > 0 || questionVisual || explanationVisual;
  const malformedImages = record.images !== undefined && record.images !== null
    && (!Array.isArray(record.images) || record.images.some((image) => !object(image) || !text(image.path)
      || (image.view !== undefined && typeof image.view !== 'string')));
  const malformedTables = record.tables !== undefined && record.tables !== null
    && (!Array.isArray(record.tables) || record.tables.some((table) => !object(table)));
  const unsupportedVisuals = record.visuals !== undefined && record.visuals !== null
    && (!Array.isArray(record.visuals) || record.visuals.some((visual) => !object(visual) || !['question', 'explanation'].includes(text(visual.location).toLowerCase())));

  if (text(record.section) !== section) reasons.push('section-mismatch');
  if (sourceIdentity(record).malformed) reasons.push('malformed-source-ids');
  if (!['single_choice', 'five_yes_no', 'true_false_cant_tell'].includes(format)) reasons.push('unsupported-format');
  if ((format === 'five_yes_no' && section !== 'DM') || (format === 'true_false_cant_tell' && section !== 'VR')) reasons.push('section-format-mismatch');
  const renderer = rendererFor(format, hasQuestionTable(record));
  if (Object.hasOwn(record, 'renderer') && text(record.renderer) !== renderer) reasons.push('conflicting-renderer');
  if (section === 'VR') {
    const passage = record.__passageReview;
    if (object(passage)) {
      if (Object.hasOwn(passage, 'section') && text(passage.section) !== section) reasons.push('conflicting-passage-section');
      if (Object.hasOwn(passage, 'format') && text(passage.format) !== format) reasons.push('conflicting-passage-format');
      if (Object.hasOwn(passage, 'renderer') && text(passage.renderer) !== renderer) reasons.push('conflicting-renderer');
    }
    if (!/^vrg-[a-f0-9]{24}$/.test(text(record.group_id))) reasons.push(text(record.group_id) ? 'invalid-vr-passage-group' : 'missing-vr-passage-group');
    if (!displayText(text(record.stimulus))) reasons.push('missing-vr-stimulus');
    if (record.__partialVrPassage) reasons.push('invalid-vr-passage-size');
    if (record.__conflictingVrPassage) reasons.push('inconsistent-passage-group');
    if (!agreesWithVrCapture(record)) reasons.push('conflicting-vr-capture');
    if (hasQuestionTable(record)) reasons.push('unsupported-vr-table');
  }
  if (!displayText(prompt)) reasons.push('missing-prompt');
  const category = Array.isArray(record.suggested_topics) ? text(record.suggested_topics[0]) : '';
  if (category && !displayText(category)) reasons.push('malformed-category');
  if (section !== 'VR' && text(record.stimulus) && !displayText(text(record.stimulus))) reasons.push('malformed-stimulus');
  if (!displayText(explanation) || !object(record.explanation_read) || record.explanation_read.status !== 'captured') reasons.push('missing-captured-explanation');
  // The record itself must always supply a check list. Nested lists are optional.
  if (!Object.hasOwn(record, 'check')) reasons.push('outstanding-source-checks');
  // Keep optional nested evidence under the same review rules as the record.
  // Importing only the renderable fields must never hide a negative decision.
  const tableRows = Array.isArray(record.tables)
    ? record.tables.flatMap(table => object(table) && Array.isArray(table.rows) ? table.rows : [])
    : [];
  for (const parts of [record.images, record.visuals, record.tables, ...tableRows, format === 'five_yes_no' ? statements : []]) {
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      if (!object(part)) continue;
      reasons.push(...sourceReviewIssues(part, undefined, 'component'));
    }
  }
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
    if (choices.some(([id, value]) => !displayText(id) || !displayText(value))
      || (Array.isArray(raw) && raw.length !== choices.length)
      || (object(raw) && Object.entries(raw).some(([key, value]) => !text(key) || key !== key.trim() || !text(value)))) {
      reasons.push('malformed-choice');
    }
    if (new Set(choices.map(([, value]) => displayText(value))).size !== choices.length) reasons.push('duplicate-choice-text');
    if (new Set(choices.map(([id]) => displayText(id))).size !== choices.length) reasons.push('duplicate-choice-id');
    if (record.statements != null && (!Array.isArray(record.statements) || record.statements.length)) reasons.push('conflicting-answer-format');
  }
  let resolvedChoice: [string, string] | undefined;
  if (format === 'five_yes_no') {
    // The collection exports a second, ordered copy of the five labels.
    // It may be absent on older captures, but must agree when supplied.
    if (answer != null && (!Array.isArray(answer) || answer.length !== 5
      || answer.some((label, index) => text(label).toLowerCase() !== text(statements[index]?.answer).toLowerCase()))) {
      reasons.push('conflicting-statement-answer');
    }
    if (record.choices != null && (!(object(record.choices) || Array.isArray(record.choices)) || Object.keys(record.choices).length)) {
      reasons.push('conflicting-answer-format');
    }
    const completeStatements = Array.isArray(record.statements) && record.statements.length === 5
      && statements.length === 5 && statements.every((statement) => displayText(text(statement.statement)) && ['yes', 'no'].includes(text(statement.answer).toLowerCase()));
    if (!completeStatements) reasons.push('incomplete-five-statement-answer');
    if (statements.some(({ explanation }) => explanation != null
      && (typeof explanation !== 'string' || (text(explanation) && !displayText(explanation))))) {
      reasons.push('malformed-statement-explanation');
    }
    const statementTexts = statements.map((statement) => displayText(text(statement.statement)));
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
    const matches = singleChoiceMatches(choices, rawAnswer);
    if (!rawAnswer || choices.length < 2) reasons.push('incomplete-single-choice-answer');
    else if (matches.length !== 1) reasons.push(matches.length > 1 ? 'ambiguous-answer-mapping' : 'answer-not-mapped-to-choice');
    else resolvedChoice = matches[0];
  }
  reasons.push(...sourceReviewIssues(record, resolvedChoice));

  if (images.length && !assetsRoot) reasons.push('assets-root-required');
  for (const image of images) {
    const resolved = assetsRoot ? resolveSourceAsset(image.path, assetsRoot) : null;
    if (!supportedAssetType(image.path) || (resolved && !supportedAssetType(resolved))) reasons.push('unsupported-asset-type');
    if (assetsRoot && !resolved) reasons.push('missing-or-unsafe-asset');
  }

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

export function displayText(value: string) {
  // Compare visible text without modifying the captured value or its review
  // digest. Keep joiners and variation selectors in meaningful text.
  const visible = value
    .replace(/[\u00ad\u200b\u2060\ufeff\p{Bidi_Control}\p{Cc}]/gu, mark => /\p{White_Space}/u.test(mark) ? ' ' : '')
    .normalize('NFC').trim().replace(/\s+/g, ' ');
  return /[^\s\p{Default_Ignorable_Code_Point}]/u.test(visible) ? visible : '';
}

// Shared by source auditing and sealed bundle loading. A changed source ID
// or shuffled options cannot turn a repeated item into a distinct sibling.
export function vrPassageIssues(rows: Array<{
  stimulus: string; prompt: string; type: string; options: [string, string][];
}>) {
  const reasons: string[] = [];
  if (rows.length !== 4) reasons.push('invalid-vr-passage-size');
  if (rows.some(row => !displayText(text(row.prompt)))) reasons.push('missing-prompt');
  if (rows.some(row => !displayText(text(row.stimulus)))) reasons.push('missing-vr-stimulus');
  if (new Set(rows.map(row => row.stimulus)).size > 1) reasons.push('inconsistent-passage-group');
  if (new Set(rows.map(row => row.type)).size > 1) reasons.push('mixed-vr-question-types');
  if (rows.some(row => row.type === 'single' && (row.options.length !== 4
    || row.options.some(([id, value], i) => id !== 'ABCD'[i] || !displayText(text(value)))
    || new Set(row.options.map(([, value]) => displayText(value))).size !== 4))) reasons.push('invalid-vr-choice-options');
  if (rows.some(row => row.type === 'tfct' && (row.options.length !== 3
    || new Set(row.options.map(([id]) => id.toUpperCase())).size !== 3
    || new Set(row.options.map(([, value]) => canonicalTfctAnswer(value)).filter(Boolean)).size !== 3))) {
    reasons.push('invalid-tfct-options');
  }
  const fingerprints = rows.map(row => JSON.stringify([displayText(row.prompt),
    row.type === 'tfct' ? [] : row.options.map(([, value]) => displayText(value)).sort()]));
  if (new Set(fingerprints).size !== rows.length) reasons.push('duplicate-vr-question');
  return reasons;
}

export function qrUnitIssues(rows: Array<{
  groupId: string; category: string; stimulus?: string; table?: ImportedQuestion['table'];
}>) {
  const issues: string[] = [];
  if (rows.length !== 4) issues.push('invalid-qr-unit-size');
  if (rows.some(row => !/^qrg-[a-f0-9]{24}$/.test(row.groupId) || !displayText(text(row.category)) || !(displayText(text(row.stimulus)) || row.table))) {
    issues.push('invalid-qr-stimulus');
  }
  if (new Set(rows.map(row => canonical([row.groupId, row.category, row.stimulus || '', row.table]))).size !== 1) {
    issues.push('inconsistent-qr-unit');
  }
  return issues;
}

export function auditSource(root: unknown, section: ImportSection, assetsRoot?: string): AuditRecord[] {
  const records = recordsFromRoot(root);
  const audits = records.map((record, index) => auditRecord(record, section, index, assetsRoot));
  // A manifest has one decision per source reference. Compare all revisions
  // before filtering so a withdrawn or ungrouped row cannot be overlooked.
  const seen = new Map<string, AuditRecord>();
  const conflicts = new Set<string>();
  for (const audit of audits) {
    const previous = seen.get(audit.sourceRef);
    // A failed check on a sibling must also block an approval if that
    // check uses evidence outside the content projection.
    if (previous && (section === 'VR' || previous.sourceDigest !== audit.sourceDigest || previous.eligible !== audit.eligible)) {
      conflicts.add(audit.sourceRef);
    }
    seen.set(audit.sourceRef, audit);
  }
  for (const audit of audits) {
    if (!conflicts.has(audit.sourceRef)) continue;
    audit.eligible = false;
    audit.reasons.push(section === 'VR' ? 'duplicate-source-ref' : 'conflicting-source-revisions');
  }
  if (section === 'DM') return audits;
  const groups = new Map<string, number[]>();
  records.forEach((record, index) => {
    const groupId = text(record.group_id);
    if (!groupId || (section === 'QR' && !isQrUnit(record))) return;
    const group = groups.get(groupId) ?? [];
    group.push(index);
    groups.set(groupId, group);
  });
  for (const group of groups.values()) {
    const issues = section === 'QR' ? qrUnitIssues(group.map(index => {
      const row = records[index];
      return {
        groupId: text(row.group_id), stimulus: text(row.stimulus), table: questionTable(row),
        category: Array.isArray(row.suggested_topics) ? text(row.suggested_topics[0]) : '',
      };
    })) : vrPassageIssues(group.map(index => {
      const row = records[index];
      return {
        stimulus: text(row.stimulus), prompt: text(row.prompt_or_combined_text),
        type: text(row.format) === 'single_choice' ? 'single' : text(row.format) === 'true_false_cant_tell' ? 'tfct' : 'invalid',
        options: choiceEntries(row),
      };
    }));
    if (section === 'QR' && new Set(group.map(i => audits[i].sourceRef)).size !== group.length) issues.push('duplicate-qr-unit-member');
    if (!issues.length && group.every(index => audits[index].eligible)) continue;
    for (const index of group) {
      const audit = audits[index];
      audit.reasons = [...new Set([...audit.reasons, ...issues])];
      if (!audit.reasons.length) audit.reasons.push(section === 'QR' ? 'incomplete-qr-unit' : 'incomplete-vr-passage');
      audit.eligible = false;
    }
  }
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
  const root = parseImportJson(readFileSync(source, 'utf8'));
  const records = auditSource(root, section, assetsRoot);
  resolveAuditCliOutput(repositoryRoot, safeOutput);
  mkdirSync(dirname(safeOutput), { recursive: true });
  resolveAuditCliOutput(repositoryRoot, safeOutput);
  writeFileSync(safeOutput, `${JSON.stringify(candidateManifest(records, section), null, 2)}\n`, { flag: 'wx' });
  const eligible = records.filter((record) => record.eligible).length;
  process.stdout.write(`Audited ${records.length} records: ${eligible} eligible candidates, ${records.length - eligible} excluded. No records were marked validated.\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runCli();
