import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { QuestionAsset, ReviewQuestion, Section } from '../src/types.js';
import { conflictsWithView, hasConflictingAssetRoles, parseImportJson } from '../scripts/question-import/contract.js';
import { displayText, qrUnitIssues, vrPassageIssues } from '../scripts/question-import/validate.js';
import {
  BANK_VERSION as FIXTURE_BANK_VERSION,
  definitions,
  legacyQuestions,
  publicQuestion,
  questions as fixtureQuestions,
  responseScore,
} from './fixtures.js';

type ImportSection = Exclude<Section, 'SJT'>;
type RenderAssetRole = Extract<QuestionAsset['role'], 'question' | 'explanation'>;

type ImportedBundle = {
  schemaVersion: 3;
  generatedAt: string;
  section: ImportSection;
  questions: unknown[];
  exclusions: unknown[];
  summary: unknown;
  provenance: unknown;
};

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string {
  // Sealed exports also need visible content. Keep the original spelling
  // and formatting for display, using the shared comparison only as a check.
  return typeof value === 'string' && displayText(value) ? value.trim() : '';
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (object(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

function objectDigest(value: unknown): string {
  return createHash('sha256').update(canonical(value)).digest('hex');
}

function fileDigest(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function defaultTrustRoot(root: string): string {
  const projectRoot = resolve(process.cwd());
  const fromProject = relative(projectRoot, resolve(root));
  return !fromProject || (!fromProject.startsWith(`..${sep}`) && fromProject !== '..' && !isAbsolute(fromProject)) ? projectRoot : resolve(root);
}

function assertNoSymlinkComponents(trustedRoot: string, target: string) {
  const resolvedTrustedRoot = resolve(trustedRoot);
  const resolvedTarget = resolve(target);
  const fromRoot = relative(resolvedTrustedRoot, resolvedTarget);
  if (fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) throw new Error('Imported data path escapes its trusted project root');
  if (existsSync(resolvedTrustedRoot) && lstatSync(resolvedTrustedRoot).isSymbolicLink()) throw new Error('Imported data root must not be a symbolic link');
  let current = resolvedTrustedRoot;
  for (const component of fromRoot.split(sep).filter(Boolean)) {
    current = resolve(current, component);
    if (existsSync(current) && lstatSync(current).isSymbolicLink()) throw new Error('Imported data path must not contain symbolic links');
  }
}

function assertInside(root: string, path: string, trustedRoot = defaultTrustRoot(root)): string {
  const resolvedRoot = resolve(root);
  assertNoSymlinkComponents(trustedRoot, resolvedRoot);
  const realRoot = realpathSync(resolvedRoot);
  const candidate = isAbsolute(path) ? resolve(path) : resolve(resolvedRoot, path);
  assertNoSymlinkComponents(trustedRoot, candidate);
  const realCandidate = realpathSync(candidate);
  const fromRoot = relative(realRoot, realCandidate);
  if (fromRoot === '..' || fromRoot.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(fromRoot) || !statSync(realCandidate).isFile()) {
    throw new Error('Imported question bundle must be a regular file inside data/imported');
  }
  return realCandidate;
}

function options(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Imported question options must be an array');
  return value.map((entry) => {
    if (!object(entry) || !text(entry.id) || !text(entry.text)) throw new Error('Imported option is incomplete');
    return { id: text(entry.id), text: text(entry.text) };
  });
}

function statements(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Imported question statements must be an array');
  return value.map((entry) => {
    if (!object(entry) || !text(entry.id) || !text(entry.text)) throw new Error('Imported statement is incomplete');
    return { id: text(entry.id), text: text(entry.text) };
  });
}

function correct(value: unknown): ReviewQuestion['correct'] {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (!object(value)) throw new Error('Imported question answer is incomplete');
  const entries = Object.entries(value);
  if (!entries.length || entries.some(([key, answer]) => !key || !text(answer))) throw new Error('Imported question answer is incomplete');
  return Object.fromEntries(entries.map(([key, answer]) => [key, text(answer)]));
}

function assets(value: unknown, section: ImportSection, importedRoot: string, trustedRoot: string): QuestionAsset[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error('Imported question assets must be an array');
  const sectionPath = section.toLowerCase();
  const loaded = value.map((entry) => {
    const role = object(entry) ? text(entry.role) : '';
    if (!['source-capture', 'question', 'explanation'].includes(role)) throw new Error('Imported question asset is invalid');
    if ((entry.view !== undefined && typeof entry.view !== 'string') || conflictsWithView(entry.view, role as QuestionAsset['role'])) {
      throw new Error('Imported question asset view is invalid for its approved role');
    }
    const path = text(entry.path).replaceAll('\\', '/');
    const contentDigest = object(entry) ? text(entry.contentDigest) : '';
    const match = path.match(new RegExp(`^assets/${sectionPath}/([a-z0-9-]+-([a-f0-9]{64})\\.(?:png|jpe?g|gif|webp))$`));
    if (!match) throw new Error('Imported question asset path is invalid');
    if (!/^[a-f0-9]{64}$/.test(contentDigest) || match[2] !== contentDigest) throw new Error('Imported question asset digest is invalid');
    const verifiedPath = assertInside(importedRoot, path, trustedRoot);
    if (fileDigest(verifiedPath) !== contentDigest) throw new Error('Imported question asset bytes do not match their digest');
    return { path: `/api/imported-assets/${sectionPath}/${match[1]}`, role: role as QuestionAsset['role'], view: text(entry.view) || undefined };
  });
  // Check all roles before a public question can filter out the restricted ones.
  if (reviewedMedia({ section, assets: loaded }).length !== loaded.length) {
    throw new Error('Imported question contains conflicting asset roles');
  }
  return loaded;
}

function semanticQuestion(questionValue: ReviewQuestion, sourceValue: unknown, section: ImportSection) {
  if (!object(sourceValue)) throw new Error('Imported question must be an object');
  const assetBindings = Array.isArray(sourceValue.assets) ? sourceValue.assets.map((entry) => {
    if (!object(entry)) throw new Error('Imported question asset is invalid');
    return {
      section,
      contentDigest: text(entry.contentDigest),
      role: text(entry.role),
      view: text(entry.view) || undefined,
    };
  }) : [];
  const questionContent: Partial<ReviewQuestion> = { ...questionValue };
  delete questionContent.assets;
  return {
    id: questionValue.id,
    section,
    questionDigest: objectDigest(questionContent),
    assets: assetBindings,
  };
}

function question(value: unknown, section: ImportSection, importedRoot: string, trustedRoot: string): ReviewQuestion {
  if (!object(value)) throw new Error('Imported question must be an object');
  const renderer = text(value.renderer);
  if (!['single', 'tfct', 'yesno', 'table'].includes(renderer)) throw new Error('Imported question renderer is unsupported');
  if (text(value.section) !== section || !text(value.id) || !text(value.category) || !text(value.prompt) || !text(value.explanation)) {
    throw new Error('Imported question is missing required fields');
  }
  const groupId = text(value.groupId);
  const stimulus = text(value.stimulus);
  if (section !== 'VR' && typeof value.stimulus === 'string' && value.stimulus.trim() && !stimulus) {
    throw new Error('Imported question stimulus is invisible');
  }
  if (section === 'VR') {
    if (!/^vrg-[a-f0-9]{24}$/.test(groupId) || !stimulus) throw new Error('Imported VR passage group is invalid');
  } else if (section === 'QR' && value.groupId !== undefined) {
    if (!/^qrg-[a-f0-9]{24}$/.test(groupId)) throw new Error('Invalid QR unit identifier');
  } else if (value.groupId !== undefined) {
    throw new Error('Imported non-VR question cannot declare a passage group');
  }
  if (renderer === 'tfct' && section !== 'VR') throw new Error('Imported TFCT question must belong to VR');
  if (renderer === 'yesno' && section !== 'DM') throw new Error('Imported five-statement question must belong to DM');
  if (section === 'VR' && (renderer === 'table' || value.table !== undefined)) throw new Error('Unsupported imported VR table');
  if (renderer === 'yesno' ? value.options !== undefined : value.statements !== undefined || value.statementExplanations !== undefined) {
    throw new Error('Imported question has conflicting answer formats');
  }
  const importedCorrect = correct(value.correct);
  const imported: ReviewQuestion = {
    id: text(value.id),
    section,
    category: text(value.category),
    groupId: groupId || undefined,
    renderer: renderer as ReviewQuestion['renderer'],
    stimulus: stimulus || undefined,
    prompt: text(value.prompt),
    correct: importedCorrect,
    explanation: text(value.explanation),
    assets: assets(value.assets, section, importedRoot, trustedRoot),
  };
  if (renderer === 'yesno') {
    imported.statements = statements(value.statements);
    const expectedIds = imported.statements.map((statement) => statement.id).sort();
    const answerEntries = typeof importedCorrect === 'object' ? Object.entries(importedCorrect) : [];
    if (imported.statements.length !== 5 || new Set(imported.statements.map(row => displayText(row.text))).size !== 5
      || answerEntries.length !== 5 || answerEntries.some(([id, answer]) => !expectedIds.includes(id) || !['Yes', 'No'].includes(answer))) {
      throw new Error('Imported five-statement answer is invalid');
    }
    if (value.statementExplanations !== undefined) {
      if (!object(value.statementExplanations)) throw new Error('Imported statement explanations are invalid');
      const explanationEntries = Object.entries(value.statementExplanations);
      if (explanationEntries.some(([id, explanation]) => !expectedIds.includes(id) || !text(explanation))) {
        throw new Error('Imported statement explanations are invalid');
      }
      imported.statementExplanations = Object.fromEntries(explanationEntries.map(([id, explanation]) => [id, text(explanation)]));
    }
  } else {
    imported.options = options(value.options);
    const optionIds = imported.options.map((option) => option.id);
    if (imported.options.length < 2 || new Set(optionIds.map(id => displayText(id.toUpperCase()))).size !== optionIds.length
      || new Set(imported.options.map(option => displayText(option.text))).size !== optionIds.length
      || typeof importedCorrect !== 'string' || !optionIds.includes(importedCorrect)) {
      throw new Error('Imported single-choice answer is invalid');
    }
    if (renderer === 'tfct') {
      const expected = ['True', 'False', "Can't Tell"];
      if (imported.options.length !== expected.length || imported.options.some((option, index) => option.id !== expected[index] || option.text !== expected[index]) || !expected.includes(importedCorrect)) {
        throw new Error('Imported TFCT answer contract is invalid');
      }
    }
  }
  if (renderer === 'table' || value.table !== undefined) {
    if (!object(value.table) || !Array.isArray(value.table.columns) || !Array.isArray(value.table.rows)) throw new Error('Imported table is incomplete');
    imported.table = {
      caption: text(value.table.caption),
      columns: value.table.columns.map(text),
      rows: value.table.rows.map((row) => Array.isArray(row) ? row.map(text) : []),
    };
    if (!imported.table.caption || !imported.table.columns.length || !imported.table.rows.length || imported.table.columns.some((column) => !column) || imported.table.rows.some((row) => row.length !== imported.table!.columns.length || row.some((cell) => !cell))) {
      throw new Error('Imported table is incomplete');
    }
  }
  return imported;
}

function validateBundleProvenance(bundle: ImportedBundle) {
  if (!object(bundle.summary) || !object(bundle.provenance) || !Array.isArray(bundle.exclusions)) throw new Error('Imported question bundle provenance is incomplete');
  const provenance = bundle.provenance;
  const approvedSources = provenance.approvedSources;
  const questionDigests = provenance.questionDigests;
  const validationDigest = text(provenance.validationManifestDigest);
  const trustedBundleDigest = text(provenance.bundleContentDigest);
  if (provenance.validationSchemaVersion !== 2 || !/^[a-f0-9]{64}$/.test(validationDigest) || !/^[a-f0-9]{64}$/.test(trustedBundleDigest) || !object(approvedSources) || !object(questionDigests)) {
    throw new Error('Imported question bundle provenance is incomplete');
  }
  const imported = Number(bundle.summary.imported);
  const excluded = Number(bundle.summary.excluded);
  const total = Number(bundle.summary.total);
  if (!Number.isInteger(imported) || !Number.isInteger(excluded) || !Number.isInteger(total) || imported !== bundle.questions.length || excluded !== bundle.exclusions.length || total !== imported + excluded) {
    throw new Error('Imported question bundle summary is inconsistent');
  }
  if (!object(bundle.summary.exclusionReasons)) throw new Error('Imported question bundle summary is inconsistent');
  const exclusionReasonCounts: Record<string, number> = Object.create(null);
  const excludedRefs = new Set<string>();
  for (const exclusion of bundle.exclusions) {
    if (!object(exclusion) || !text(exclusion.sourceRef) || !/^[a-f0-9]{64}$/.test(text(exclusion.sourceDigest)) || !Array.isArray(exclusion.reasons)) {
      throw new Error('Imported question exclusion is invalid');
    }
    const reasons = exclusion.reasons.map(text);
    if (!reasons.length || reasons.some((reason) => !reason) || new Set(reasons).size !== reasons.length) {
      throw new Error('Imported question exclusion is invalid');
    }
    // The importer keeps one exact DM/QR duplicate and accounts for the
    // extra copy. Any other exclusion must remain unavailable, even when a
    // second trusted file still contains an earlier approval.
    const ref = text(exclusion.sourceRef);
    const redundantCopy = bundle.section !== 'VR' && reasons.length === 1 && reasons[0] === 'duplicate-source-ref'
      && Object.hasOwn(approvedSources, ref) && approvedSources[ref] === text(exclusion.sourceDigest);
    if (!redundantCopy) excludedRefs.add(ref);
    reasons.forEach((reason) => { exclusionReasonCounts[reason] = (exclusionReasonCounts[reason] ?? 0) + 1; });
  }
  if (canonical(bundle.summary.exclusionReasons) !== canonical(exclusionReasonCounts)) {
    throw new Error('Imported question bundle exclusion summary is inconsistent');
  }
  const approvedRefs = new Set<string>();
  for (const item of bundle.questions) {
    if (!object(item) || !object(item.source)) throw new Error('Imported question provenance is incomplete');
    const id = text(item.id);
    const sourceRef = text(item.source.ref);
    const sourceDigest = text(item.source.digest);
    if (!id || !sourceRef || !/^[a-f0-9]{64}$/.test(sourceDigest) || approvedSources[sourceRef] !== sourceDigest || questionDigests[id] !== objectDigest(item)) {
      throw new Error('Imported question provenance does not match the validated bundle');
    }
    if (approvedRefs.has(sourceRef)) throw new Error('Conflicting source decisions in imported question bundle');
    approvedRefs.add(sourceRef);
  }
  if (Object.keys(approvedSources).length !== bundle.questions.length || Object.keys(questionDigests).length !== bundle.questions.length) {
    throw new Error('Imported question bundle provenance is inconsistent');
  }
  const sealedProvenance = { ...provenance };
  delete sealedProvenance.bundleContentDigest;
  if (objectDigest({ ...bundle, provenance: sealedProvenance }) !== trustedBundleDigest) {
    throw new Error('Imported question bundle content does not match its trusted digest');
  }
  return { trustedBundleDigest, approvedRefs, excludedRefs };
}

const privateAssetPath = /^\/api\/imported-assets\/(vr|dm|qr)\/([a-z0-9-]+-([a-f0-9]{64})\.(?:png|jpe?g|gif|webp))$/;
const privateAssetFile = /^[a-z0-9-]+-([a-f0-9]{64})\.(?:png|jpe?g|gif|webp)$/;

function reviewedMedia(row: { section?: string; assets?: QuestionAsset[] }): QuestionAsset[] {
  const list = row?.assets;
  if (!Array.isArray(list)) return [];
  const approvals: { contentDigest: string; role: QuestionAsset['role'] }[] = [];
  for (const asset of list) {
    if (!asset || typeof asset.path !== 'string' || !['question', 'explanation', 'source-capture'].includes(asset.role)) return [];
    const match = asset.path.match(privateAssetPath);
    if (!match || match[1].toUpperCase() !== row.section
      || (asset.view !== undefined && typeof asset.view !== 'string')
      || conflictsWithView(asset.view, asset.role)) return [];
    // Saved attempts keep the verified digest in the filename, not a separate field.
    approvals.push({ contentDigest: match[3], role: asset.role });
  }
  return hasConflictingAssetRoles(approvals) ? [] : list;
}

export function scopeImportedAssets<T extends { section?: string; assets?: QuestionAsset[] }>(question: T, attemptId: string, roles: RenderAssetRole[]): T {
  const allowed = new Set<RenderAssetRole>(roles);
  const assets = reviewedMedia(question).flatMap((asset) => {
    if (!allowed.has(asset.role as RenderAssetRole)) return [];
    const match = asset.path.match(privateAssetPath);
    if (!match) return [];
    const section = match[1].toLowerCase();
    const file = match[2];
    return [{
      ...asset,
      path: `/api/attempts/${encodeURIComponent(attemptId)}/imported-assets/${asset.role}/${section}/${file}`,
    }];
  });
  return { ...question, assets: assets.length ? assets : undefined };
}

export function authorizeAttemptAsset(
  attempt: { id: string; status: string; bankVersion: string },
  currentBankVersion: string,
  request: { attemptId: string; role: string; section: string; file: string },
  questions: Array<{ section?: string; assets?: QuestionAsset[] }>,
): { section: ImportSection; file: string } | null {
  const section = request.section.toUpperCase();
  if (request.attemptId !== attempt.id || !['VR', 'DM', 'QR'].includes(section) || !privateAssetFile.test(request.file)) return null;
  if (request.role !== 'question' && request.role !== 'explanation') return null;
  const submitted = attempt.status === 'submitted';
  const current = (attempt.status === 'active' || attempt.status === 'transition') && attempt.bankVersion === currentBankVersion;
  if (!submitted && !current) return null;
  if (!submitted && request.role !== 'question') return null;
  const basePath = `/api/imported-assets/${section.toLowerCase()}/${request.file}`;
  const belongsToAttempt = Array.isArray(questions) && questions.some((question) => question?.section === section && reviewedMedia(question).some((asset) => (
    asset.role === request.role && asset.path === basePath
  )));
  return belongsToAttempt ? { section: section as ImportSection, file: request.file } : null;
}

// Source IDs, choice labels, file names and explanations may change across
// exports. Compare what the student is given, preserving mathematical signs,
// decimal points, units, table structure and visible diagram identities.
export function questionFingerprint(q: ReviewQuestion) {
  const normal = (value: string) => displayText(value).toLowerCase()
    .replace(/[’‘]/g, "'").replace(/[\s.!?,;:]+$/u, '');
  return objectDigest([
    q.section, normal(q.stimulus ?? ''), normal(q.prompt),
    q.options?.map(o => normal(o.text)).sort() ?? null,
    q.statements?.map(s => normal(s.text)).sort() ?? null,
    q.table ? [q.table.columns, ...q.table.rows].map(row => row.map(normal)) : null,
    q.assets?.filter(a => a.role === 'question').map(a => a.path.match(privateAssetPath)?.[3]).sort() ?? [],
  ]);
}

export function createQuestionSource(
  bundleFiles: string[] = [],
  importedRoot = resolve(process.cwd(), 'data/imported'),
  trustedBundleDigests: string[] = [],
  trustedRoot = defaultTrustRoot(importedRoot),
) {
  if (bundleFiles.length !== trustedBundleDigests.length || trustedBundleDigests.some((digest) => !/^[a-f0-9]{64}$/.test(digest))) {
    throw new Error('Each imported question bundle requires one trusted bundle digest in the same order');
  }
  if (!bundleFiles.length) {
    const fixtureMap = new Map([...legacyQuestions, ...fixtureQuestions].map((item) => [item.id, item]));
    return {
      bankVersion: FIXTURE_BANK_VERSION,
      source: 'synthetic-fixtures' as const,
      isImportedSection: () => false,
      questionById: (id: string) => structuredClone(fixtureMap.get(id)),
      questionIds: (section: Section) => fixtureQuestions.filter((item) => item.section === section).map((item) => item.id),
    };
  }

  const imported: ReviewQuestion[] = [];
  const semanticQuestions: Array<ReturnType<typeof semanticQuestion>> = [];
  const approvals = new Set<string>();
  const exclusions = new Set<string>();
  const groupOwner = new Map<string, number>();
  for (const [index, file] of bundleFiles.entries()) {
    const path = assertInside(importedRoot, file, trustedRoot);
    const raw = readFileSync(path, 'utf8');
    const parsedBundle = parseImportJson(raw);
    if (!object(parsedBundle)) throw new Error('Invalid imported question bundle');
    if (parsedBundle.schemaVersion === 2) {
      throw new Error('Legacy schema-2 imported question bundle must be regenerated as schema 3');
    }
    const bundle = parsedBundle as ImportedBundle;
    if (bundle.schemaVersion !== 3 || !['VR', 'DM', 'QR'].includes(bundle.section) || !Array.isArray(bundle.questions) || !text(bundle.generatedAt) || Number.isNaN(Date.parse(bundle.generatedAt))) {
      throw new Error('Invalid imported question bundle');
    }
    const { trustedBundleDigest, approvedRefs, excludedRefs } = validateBundleProvenance(bundle);
    if (trustedBundleDigest !== trustedBundleDigests[index]) {
      throw new Error('Imported question bundle does not match its trusted bundle digest');
    }
    if (!bundle.questions.length) throw new Error('Configured question bundle contains no approved questions');
    for (const ref of excludedRefs) {
      const key = bundle.section + ':' + ref;
      if (approvals.has(key)) throw new Error('Conflicting source decisions in imported question bundles');
      exclusions.add(key);
    }
    for (const ref of approvedRefs) {
      const key = bundle.section + ':' + ref;
      if (approvals.has(key) || exclusions.has(key)) throw new Error('Conflicting source decisions in imported question bundles');
      approvals.add(key);
    }
    for (const item of bundle.questions) {
      const parsed = question(item, bundle.section, importedRoot, trustedRoot);
      if (parsed.groupId) {
        const owner = groupOwner.get(parsed.groupId);
        if (owner !== undefined && owner !== index) throw new Error('Imported passage or unit spans independently validated bundles');
        groupOwner.set(parsed.groupId, index);
      }
      imported.push(parsed);
      semanticQuestions.push(semanticQuestion(parsed, item, bundle.section));
    }
  }

  const ids = new Set([...legacyQuestions, ...fixtureQuestions].map(item => item.id));
  const passages = new Map<string, ReviewQuestion[]>();
  for (const item of imported) {
    if (ids.has(item.id)) throw new Error('Duplicate imported question id');
    ids.add(item.id);
    if (item.groupId) {
      const group = passages.get(item.groupId) ?? [];
      group.push(item);
      passages.set(item.groupId, group);
    }
  }
  for (const group of passages.values()) {
    if (group[0].section === 'QR') {
      const issues = qrUnitIssues(group.map(q => ({ ...q, groupId: q.groupId! })));
      if (issues.length) throw new Error('Invalid imported QR unit: ' + issues.join(', '));
      continue;
    }
    const issues = vrPassageIssues(group.map(item => ({
      stimulus: item.stimulus!, prompt: item.prompt, type: item.renderer,
      options: item.options!.map(option => [option.id, option.text]),
    })));
    if (issues.includes('inconsistent-passage-group')) throw new Error('Imported VR passage group has inconsistent stimulus text');
    if (issues.length) throw new Error('Invalid imported VR passage: ' + issues.join(', '));
  }
  const fingerprints = new Set<string>();
  for (const item of imported) {
    const key = questionFingerprint(item);
    if (fingerprints.has(key)) throw new Error('Duplicate imported question content');
    fingerprints.add(key);
  }
  const importedSections = new Set(imported.map((item) => item.section));
  const activeQuestions = [
    ...imported,
    ...fixtureQuestions.filter((item) => !importedSections.has(item.section)),
  ];
  const lookupMap = new Map([...legacyQuestions, ...fixtureQuestions, ...imported].map((item) => [item.id, item]));
  const versionDigest = objectDigest({
    fixtureBankVersion: FIXTURE_BANK_VERSION,
    questions: semanticQuestions,
  }).slice(0, 16);
  return {
    bankVersion: `local-import-${versionDigest}`,
    source: 'private-local-import' as const,
    isImportedSection: (section: Section) => importedSections.has(section),
    // A view or snapshot consumer must never mutate the approved bank behind its version.
    questionById: (id: string) => structuredClone(lookupMap.get(id)),
    questionIds: (section: Section) => activeQuestions.filter((item) => item.section === section).map((item) => item.id),
  };
}

// Test processes may inherit the operator's private preview configuration.
// Provider tests supply their own synthetic bundles directly to createQuestionSource.
const importEnv: NodeJS.ProcessEnv = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true' ? {} : process.env;
const configuredFiles = (importEnv.MEDENTRY_IMPORTED_BANK_FILES ?? '').split(',').map((value) => value.trim()).filter(Boolean);
const legacyTrustedDigestSetting = importEnv.MEDENTRY_TRUSTED_VALIDATION_DIGESTS ?? '';
const trustedBundleDigestSetting = importEnv.MEDENTRY_TRUSTED_BUNDLE_DIGESTS ?? '';
if (configuredFiles.length && legacyTrustedDigestSetting && !trustedBundleDigestSetting) {
  throw new Error('Schema-3 imported bundles require MEDENTRY_TRUSTED_BUNDLE_DIGESTS; regenerate the bundle and replace the legacy validation-digest setting');
}
const configuredTrustedBundleDigests = trustedBundleDigestSetting ? trustedBundleDigestSetting.split(',').map((value) => value.trim()) : [];
if (configuredFiles.length && (process.env.NODE_ENV === 'production' || process.env.GITHUB_PAGES === 'true')) {
  throw new Error('Private imported question bundles cannot be enabled in a production or public static build');
}

const activeSource = createQuestionSource(configuredFiles, resolve(process.cwd(), 'data/imported'), configuredTrustedBundleDigests);

export const BANK_VERSION = activeSource.bankVersion;
export const QUESTION_SOURCE = activeSource.source;
export const isImportedSection = activeSource.isImportedSection;
export const questionById = activeSource.questionById;
export const questionIds = activeSource.questionIds;
export const rehearsalQuestionIds = (section: Section) => fixtureQuestions.filter((item) => item.section === section).map((item) => item.id);
function verifiedAsset(
  section: string,
  file: string,
  assetRoot = resolve(process.cwd(), 'data/imported/assets'),
  trustedRoot = defaultTrustRoot(assetRoot),
) {
  const normalizedSection = section.toLowerCase();
  const filenameMatch = file.match(privateAssetFile);
  if (!['vr', 'dm', 'qr'].includes(normalizedSection) || !filenameMatch || !existsSync(assetRoot)) return null;
  try {
    const path = assertInside(assetRoot, resolve(assetRoot, normalizedSection, file), trustedRoot);
    const bytes = readFileSync(path);
    return createHash('sha256').update(bytes).digest('hex') === filenameMatch[1] ? { path, bytes } : null;
  } catch { return null; }
}

// Path inspection for import checks. Do not reopen the path to serve it.
export function resolveImportedAsset(...args: Parameters<typeof verifiedAsset>): string | null {
  return verifiedAsset(...args)?.path ?? null;
}

export function readImportedAsset(...args: Parameters<typeof verifiedAsset>): Buffer | null {
  return verifiedAsset(...args)?.bytes ?? null;
}
export { definitions, publicQuestion, responseScore };
