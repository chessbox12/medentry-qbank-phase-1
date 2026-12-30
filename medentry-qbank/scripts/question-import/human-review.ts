import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { parseImportJson, type ImportSection, type ImportedAssetRole, type SourceRecord, type ValidationManifest } from './contract.js';
import { assertOutputWithin, auditRecord, hasExplanationVisual, hasQuestionVisual, resolveSourceAsset, sourceImages } from './validate.js';

const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
export type HumanDecision = { ticket: string; confirmed: true; roles: ImportedAssetRole[] };
const formats: Record<string, string> = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.gif': 'gif', '.webp': 'webp' };

// A single private review action. The client never supplies a file path,
// source ID, trusted digest or approval manifest. No bulk approval route.
export function inspectCandidate(root: string, section: ImportSection, row: SourceRecord, index: number,
  checkpoint: string, manifest: ValidationManifest, decision?: HumanDecision) {
  if (!['QR', 'VR', 'DM'].includes(section) || manifest.section !== section || manifest.schemaVersion !== 2
    || !['official', 'review'].includes(String(row.explanation_source))) throw Error('Unsupported source');
  const dir = resolve(root, 'data/imported/continuous', section.toLowerCase());
  const assets = resolve(dir, 'assets');
  if (realpathSync(dir) !== dir || (existsSync(assets) && realpathSync(assets) !== assets)) throw Error('Invalid directory');
  const audit = auditRecord(row, section, index, assets);
  const ref = audit.sourceRef;
  const pending = manifest.entries[ref];
  if (!audit.eligible || pending?.validated !== false || pending.sourceDigest !== audit.sourceDigest
    || Object.keys(pending.assetReviews ?? {}).length !== audit.assets.length) throw Error('Record changed');
  const sources = sourceImages(row);
  let totalBytes = 0;
  const media = audit.assets.map(({ reviewKey, sourcePath, contentDigest }, i) => {
    const expected = pending.assetReviews?.[reviewKey];
    const path = resolveSourceAsset(sourcePath, assets);
    if (!path || !expected || expected.sourcePath !== sourcePath || expected.contentDigest !== contentDigest
      || (totalBytes += statSync(path).size) > 24 * 1024 * 1024) throw Error('Asset changed');
    const bytes = readFileSync(path);
    const format = formats[extname(path).toLowerCase()];
    if (!format || hash(bytes) !== contentDigest) throw Error('Asset changed');
    // Full captures can be inspected here but must never reach learners.
    const view = sources[i].view;
    const allowed: ImportedAssetRole[] = ['source-capture'];
    if (view === 'question diagram') allowed.push('question');
    if (view === 'explanation diagram') allowed.push('explanation');
    return { allowed, url: decision ? '' : 'data:image/' + format + ';base64,' + bytes.toString('base64') };
  });
  const target = resolve(dir, 'approved.json');
  function current() {
    if (!existsSync(target)) return '';
    if (realpathSync(target) !== target || !statSync(target).isFile()) throw Error('Invalid approval file');
    return readFileSync(target, 'utf8');
  }
  const before = current();
  const approved = before ? parseImportJson(before) as ValidationManifest : { schemaVersion: 2 as const, section, entries: {} as ValidationManifest['entries'] };
  if (approved.schemaVersion !== 2 || approved.section !== section || !approved.entries
    || typeof approved.entries !== 'object' || Array.isArray(approved.entries)
    || Object.keys(approved).some(k => !['schemaVersion','section','entries'].includes(k))) throw Error('Invalid approvals');
  const previous = approved.entries[ref];
  const ticket = hash(JSON.stringify([checkpoint, section, ref, audit.sourceDigest, audit.assets, hash(before)]));
  if (!decision) return { ticket, media, recorded: previous?.validated === true, changed: previous?.validated === true &&
    (previous.sourceDigest !== audit.sourceDigest || audit.assets.some(a => previous.assetReviews?.[a.reviewKey]?.contentDigest !== a.contentDigest)) };
  if (decision.ticket !== ticket || decision.confirmed !== true || previous?.validated !== undefined
    || !Array.isArray(decision.roles) || decision.roles.length !== media.length
    || media.some((m, i) => !m.allowed.includes(decision.roles[i]))
    || (hasQuestionVisual(row) && !decision.roles.includes('question'))
    || (hasExplanationVisual(row) && !decision.roles.includes('explanation'))) throw Error('Invalid approval');
  approved.entries[ref] = {
    validated: true, reviewedAt: new Date().toISOString(), sourceDigest: audit.sourceDigest, mediaReviewed: true,
    assetReviews: Object.fromEntries(audit.assets.map(({ reviewKey, sourcePath, contentDigest }, i) =>
      [reviewKey, { sourcePath, contentDigest, role: decision.roles[i], mediaReviewed: true }])),
  };
  const temp = assertOutputWithin(dir, resolve(dir, 'approval-' + randomUUID() + '.tmp'), root);
  assertOutputWithin(dir, target, root);
  const lock = resolve(dir, '.review-lock');
  writeFileSync(lock, '', { flag: 'wx', mode: 0o600 });
  try {
    writeFileSync(temp, JSON.stringify(approved), { flag: 'wx', mode: 0o600 });
    if (current() !== before || hash(readFileSync(resolve(dir, 'bank.json'))) !== checkpoint) throw Error('Stale review');
    renameSync(temp, target);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
    unlinkSync(lock);
  }
  return { ticket: '', media: [], recorded: true, changed: false };
}
