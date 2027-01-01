import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ImportBundle, ImportedAsset, ImportedAssetRole, ImportedQuestion, ImportSection, SourceRecord, ValidationEntry, ValidationManifest } from './contract.js';
import { conflictsWithView, hasConflictingAssetRoles, parseImportJson } from './contract.js';
import { isQrUnit } from './validate.js';
import { assertOutputWithin, auditSource, choiceEntries, hasExplanationVisual, hasQuestionVisual, questionTable, recordsFromRoot, rendererFor, resolveSourceAsset, singleChoiceMatches, sourceImages, supportedAssetType, unsupportedExplanationSource } from './validate.js';

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (object(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

function digest(value: unknown): string {
  return createHash('sha256').update(canonical(value)).digest('hex');
}

function bundleContentDigest(bundle: ImportBundle): string {
  const provenance: Partial<ImportBundle['provenance']> = { ...bundle.provenance };
  delete provenance.bundleContentDigest;
  return digest({ ...bundle, provenance });
}

function contentDigest(value: Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

type ReviewedAsset = { role: ImportedAssetRole; contentDigest: string; source: string; bytes: Buffer };

// Only explicit JSON data can authorise an import. Inherited, hidden or
// computed decisions would otherwise be missing from the manifest seal.
function reviewObject(value: unknown, fields?: readonly string[]): boolean {
  if (!object(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== null && prototype !== Object.prototype) return false;
  return Reflect.ownKeys(value).every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return typeof key === 'string' && (!fields || fields.includes(key))
      && descriptor?.enumerable && 'value' in descriptor;
  });
}

function reviewedAssets(record: SourceRecord, validation: ValidationEntry, assetsRoot: string) {
  const allowedRoles = new Set<ImportedAssetRole>(['question', 'explanation', 'source-capture']);
  const approved = new Map<string, ReviewedAsset>();
  const reasons: string[] = [];
  const images = sourceImages(record);
  if (validation.assetReviews !== undefined && !reviewObject(validation.assetReviews)) {
    return { approved, reasons: ['invalid-asset-review'] };
  }
  const expectedReviewKeys = new Set(images.map((image) => image.reviewKey));
  if (Object.keys(validation.assetReviews ?? {}).some((reviewKey) => !expectedReviewKeys.has(reviewKey))) {
    reasons.push('unexpected-asset-review');
  }
  for (const image of images) {
    const review = validation.assetReviews?.[image.reviewKey];
    if (!review || !reviewObject(review, ['sourcePath', 'contentDigest', 'mediaReviewed', 'role', 'note'])
      || (review.note !== undefined && typeof review.note !== 'string') || review.mediaReviewed !== true) {
      reasons.push('asset-media-not-validated');
      continue;
    }
    if (review.sourcePath !== image.path) {
      reasons.push('asset-review-source-mismatch');
      continue;
    }
    const source = resolveSourceAsset(image.path, assetsRoot);
    if (!source) {
      reasons.push('missing-or-unsafe-asset');
      continue;
    }
    if (!supportedAssetType(source)) {
      reasons.push('unsupported-asset-type');
      continue;
    }
    const bytes = readFileSync(source);
    const currentContentDigest = contentDigest(bytes);
    if (!/^[a-f0-9]{64}$/.test(review.contentDigest) || review.contentDigest !== currentContentDigest) {
      reasons.push('asset-content-digest-mismatch');
      continue;
    }
    const role = review.role === undefined ? 'source-capture' : review.role;
    if (!allowedRoles.has(role)) {
      reasons.push('invalid-asset-role');
      continue;
    }
    if (conflictsWithView(image.view, role)) {
      reasons.push('conflicting-asset-role');
      continue;
    }
    approved.set(image.reviewKey, { role, contentDigest: currentContentDigest, source, bytes });
  }
  if (hasConflictingAssetRoles(approved.values())) reasons.push('conflicting-asset-role');
  return { approved, reasons: [...new Set(reasons)] };
}

function copyAssets(record: SourceRecord, id: string, approved: Map<string, ReviewedAsset>, assetsOutput: string, assetReferenceRoot: string): ImportedAsset[] {
  const repositoryRoot = resolve(assetReferenceRoot, '../..');
  return sourceImages(record).map((image, index) => {
    const reviewed = approved.get(image.reviewKey);
    if (!reviewed) throw new Error('Asset approval disappeared after validation');
    const extension = extname(reviewed.source).toLowerCase() || '.bin';
    const filename = `${id}-${String(index + 1).padStart(2, '0')}-${reviewed.contentDigest}${extension}`;
    const verifiedAssetsOutput = assertOutputWithin(resolve(assetReferenceRoot, 'assets'), assetsOutput, repositoryRoot);
    mkdirSync(verifiedAssetsOutput, { recursive: true });
    const destination = resolve(assetsOutput, filename);
    const relativeAssetPath = relative(resolve(assetReferenceRoot), destination);
    if (!relativeAssetPath || relativeAssetPath === '..' || relativeAssetPath.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(relativeAssetPath)) {
      throw new Error('Asset output must stay inside the private imported-data root');
    }
    if (existsSync(destination)) {
      assertOutputWithin(resolve(assetReferenceRoot, 'assets'), destination, repositoryRoot);
      if (contentDigest(readFileSync(destination)) !== reviewed.contentDigest) throw new Error('Content-addressed asset collision');
    } else {
      assertOutputWithin(resolve(assetReferenceRoot, 'assets'), destination, repositoryRoot);
      writeFileSync(destination, reviewed.bytes, { flag: 'wx' });
    }
    return {
      path: relativeAssetPath.replaceAll('\\', '/'),
      contentDigest: reviewed.contentDigest,
      role: reviewed.role,
      ...(image.view ? { view: image.view } : {}),
    };
  });
}

function toQuestion(record: SourceRecord, section: ImportSection, ref: string, digest: string, assets: ImportedAsset[]): ImportedQuestion {
  const choices = choiceEntries(record);
  const statements = Array.isArray(record.statements) ? record.statements.filter(object) : [];
  const format = text(record.format);
  const table = questionTable(record);
  const rawAnswer = text(record.correct_answer);
  const matches = format === 'single_choice' ? singleChoiceMatches(choices, rawAnswer) : [];
  if (format === 'single_choice' && matches.length !== 1) throw new Error('Single-choice approval no longer resolves to one option');
  const correct = format === 'five_yes_no'
    ? Object.fromEntries(statements.map((statement, index) => [`s${index + 1}`, text(statement.answer)]))
    : format === 'true_false_cant_tell' ? canonicalTfctAnswer(record.correct_answer) : matches[0][0];
  const statementExplanations = Object.fromEntries(statements.flatMap((statement, index) => {
    const explanation = text(statement.explanation);
    return explanation ? [[`s${index + 1}`, explanation]] : [];
  }));
  const question: ImportedQuestion = {
    id: `imported-${ref}`,
    section,
    category: Array.isArray(record.suggested_topics) && text(record.suggested_topics[0]) ? text(record.suggested_topics[0]) : format === 'true_false_cant_tell' ? 'T/F/CT' : 'Uncategorised',
    renderer: rendererFor(format, Boolean(table)),
    prompt: text(record.prompt_or_combined_text),
    correct: typeof correct === 'object' ? Object.fromEntries(Object.entries(correct).map(([key, value]) => [key, value.toLowerCase() === 'yes' ? 'Yes' : 'No'])) : correct,
    explanation: text(record.explanation),
    assets,
    source: { ref, digest },
  };
  const stimulus = text(record.stimulus);
  if (stimulus) question.stimulus = stimulus;
  const groupId = text(record.group_id);
  if ((section === 'VR' || isQrUnit(record)) && groupId) question.groupId = groupId;
  if (format === 'five_yes_no') {
    question.statements = statements.map((statement, index) => ({ id: `s${index + 1}`, text: text(statement.statement) }));
    if (Object.keys(statementExplanations).length) question.statementExplanations = statementExplanations;
  } else if (format === 'true_false_cant_tell') {
    question.options = ['True', 'False', "Can't Tell"].map((value) => ({ id: value, text: value }));
  } else {
    question.options = choices.map(([id, choice]) => ({ id, text: choice }));
  }
  if (table) question.table = table;
  return question;
}

export function importSource(root: unknown, section: ImportSection, manifest: ValidationManifest, assetsRoot: string, assetsOutput: string, assetReferenceRoot: string): ImportBundle {
  if (!reviewObject(manifest, ['schemaVersion', 'section', 'entries']) || !reviewObject(manifest.entries)
    || manifest.schemaVersion !== 2 || manifest.section !== section || !['VR', 'DM', 'QR'].includes(section)) {
    throw new Error('Validation manifest does not match the requested section or schema');
  }
  const expectedAssetsOutput = resolve(assetReferenceRoot, 'assets', section.toLowerCase());
  if (resolve(assetsOutput) !== expectedAssetsOutput) throw new Error('Asset output must match the private section asset directory');
  const repositoryRoot = resolve(assetReferenceRoot, '../..');
  const safeAssetsOutput = assertOutputWithin(resolve(assetReferenceRoot, 'assets'), assetsOutput, repositoryRoot);
  const questions: ImportedQuestion[] = [];
  const exclusions: ImportBundle['exclusions'] = [];
  const reasonCounts: Record<string, number> = {};
  const records = recordsFromRoot(root);
  const audits = auditSource(root, section, assetsRoot);
  const exclude = (sourceRef: string, sourceDigest: string, reasons: string[]) => {
    const uniqueReasons = [...new Set(reasons)];
    exclusions.push({ sourceRef, sourceDigest, reasons: uniqueReasons });
    uniqueReasons.forEach((reason) => { reasonCounts[reason] = (reasonCounts[reason] ?? 0) + 1; });
  };

  const importedRefs = new Set<string>();
  function prepare(index: number): { reasons: string[] } | { approved: Map<string, ReviewedAsset> } {
    const record = records[index];
    const audit = audits[index];
    if (!audit.eligible) return { reasons: audit.reasons };
    const validation = manifest.entries[audit.sourceRef];
    if (!validation || !reviewObject(validation, ['validated', 'sourceDigest', 'reviewedAt', 'mediaReviewed', 'assetReviews', 'note'])
      || validation.validated !== true) return { reasons: ['not-explicitly-validated'] };
    if (validation.sourceDigest !== audit.sourceDigest) return { reasons: ['validation-digest-mismatch'] };
    if (unsupportedExplanationSource(record)) return { reasons: ['unsupported-explanation-source'] };
    if (audit.hasQuestionMedia && validation.mediaReviewed !== true) return { reasons: ['question-media-not-validated'] };
    if ((validation.note !== undefined && typeof validation.note !== 'string')
      || (validation.reviewedAt !== undefined && typeof validation.reviewedAt !== 'string')
      || (validation.mediaReviewed !== undefined && typeof validation.mediaReviewed !== 'boolean')) {
      return { reasons: ['invalid-validation-entry'] };
    }
    const assetReview = reviewedAssets(record, validation, assetsRoot);
    if (hasQuestionVisual(record) && ![...assetReview.approved.values()].some((asset) => asset.role === 'question')) {
      assetReview.reasons.push('question-visual-missing-render-asset');
    }
    if (hasExplanationVisual(record) && ![...assetReview.approved.values()].some((asset) => asset.role === 'explanation')) {
      assetReview.reasons.push('explanation-visual-missing-render-asset');
    }
    if (assetReview.reasons.length) return { reasons: assetReview.reasons };
    if (importedRefs.has(audit.sourceRef)) return { reasons: ['duplicate-source-ref'] };
    return { approved: assetReview.approved };
  }

  // Resolve every approval in a passage before copying any of its assets.
  // Keep only one group's approved media in memory, and preserve source order
  // even if records from different passages were interleaved in the export.
  const groups = new Map<string, number[]>();
  records.forEach((record, index) => {
    const key = section === 'VR' || isQrUnit(record) ? text(record.group_id) : String(index);
    const group = groups.get(key) ?? [];
    group.push(index);
    groups.set(key, group);
  });
  const outcomes: Array<ImportedQuestion | string[]> = [];
  for (const group of groups.values()) {
    const prepared = group.map(prepare);
    const incomplete = prepared.some((entry) => 'reasons' in entry);
    prepared.forEach((entry, offset) => {
      const index = group[offset];
      if ('reasons' in entry || incomplete) {
        outcomes[index] = 'reasons' in entry ? entry.reasons : [section === 'QR' ? 'incomplete-qr-unit' : 'incomplete-vr-passage'];
        return;
      }
      const record = records[index];
      const audit = audits[index];
      const assets = copyAssets(record, audit.sourceRef, entry.approved, safeAssetsOutput, assetReferenceRoot);
      outcomes[index] = toQuestion(record, section, audit.sourceRef, audit.sourceDigest, assets);
      importedRefs.add(audit.sourceRef);
    });
  }
  outcomes.forEach((outcome, index) => {
    if (Array.isArray(outcome)) exclude(audits[index].sourceRef, audits[index].sourceDigest, outcome);
    else questions.push(outcome);
  });

  const bundle: ImportBundle = {
    schemaVersion: 3,
    generatedAt: new Date().toISOString(),
    section,
    questions,
    exclusions,
    summary: { total: records.length, imported: questions.length, excluded: records.length - questions.length, exclusionReasons: reasonCounts },
    provenance: {
      validationSchemaVersion: 2,
      validationManifestDigest: digest(manifest),
      approvedSources: Object.fromEntries(questions.map((question) => [question.source.ref, question.source.digest])),
      questionDigests: Object.fromEntries(questions.map((question) => [question.id, digest(question)])),
      bundleContentDigest: '',
    },
  };
  bundle.provenance.bundleContentDigest = bundleContentDigest(bundle);
  return bundle;
}

function canonicalTfctAnswer(value: unknown): 'True' | 'False' | "Can't Tell" | '' {
  const normalized = text(value).replaceAll('’', "'").toLowerCase();
  if (normalized === 'true') return 'True';
  if (normalized === 'false') return 'False';
  if (normalized === "can't tell") return "Can't Tell";
  return '';
}

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

export function resolveImportCliOutputs(repositoryRoot: string, output: string, assetsOutput: string) {
  const importedRoot = resolve(repositoryRoot, 'data/imported');
  const privateAssetsRoot = resolve(importedRoot, 'assets');
  return {
    importedRoot,
    bundleOutput: assertOutputWithin(importedRoot, output, repositoryRoot),
    assetsOutput: assertOutputWithin(privateAssetsRoot, assetsOutput, repositoryRoot),
  };
}

function runCli() {
  const source = argument('--source');
  const validationPath = argument('--validation');
  const section = argument('--section') as ImportSection | undefined;
  const assetsRoot = argument('--assets-root');
  const assetsOutput = argument('--assets-output');
  const output = argument('--output');
  if (!source || !validationPath || !section || !assetsRoot || !assetsOutput || !output || !['VR', 'DM', 'QR'].includes(section)) {
    throw new Error('Usage: import-bank.ts --source FILE --validation FILE --section VR|DM|QR --assets-root DIR --assets-output DIR --output FILE');
  }
  const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const paths = resolveImportCliOutputs(repositoryRoot, output, assetsOutput);
  const root = parseImportJson(readFileSync(source, 'utf8'));
  const manifest = parseImportJson(readFileSync(validationPath, 'utf8')) as ValidationManifest;
  const bundle = importSource(root, section, manifest, assetsRoot, paths.assetsOutput, paths.importedRoot);
  resolveImportCliOutputs(repositoryRoot, paths.bundleOutput, paths.assetsOutput);
  mkdirSync(dirname(paths.bundleOutput), { recursive: true });
  resolveImportCliOutputs(repositoryRoot, paths.bundleOutput, paths.assetsOutput);
  writeFileSync(paths.bundleOutput, `${JSON.stringify(bundle, null, 2)}\n`, { flag: 'wx' });
  process.stdout.write(`Imported ${bundle.summary.imported} of ${bundle.summary.total} records; ${bundle.summary.excluded} excluded.\n`);
  process.stdout.write(`Reviewed validation-manifest digest: ${bundle.provenance.validationManifestDigest}\n`);
  process.stdout.write(`Trusted bundle digest: ${bundle.provenance.bundleContentDigest}\n`);
  process.stdout.write('Copy the trusted bundle digest into MEDENTRY_TRUSTED_BUNDLE_DIGESTS in the same order as MEDENTRY_IMPORTED_BANK_FILES.\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runCli();
