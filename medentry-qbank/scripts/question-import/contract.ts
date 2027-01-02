import { stripVTControlCharacters } from 'node:util';

export function parseImportJson(raw: string): unknown {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    // Native errors can echo fragments of the private input.
    throw new SyntaxError('Invalid import JSON');
  }
  // JSON.parse silently keeps only the last occurrence of a member. Check
  // the original, now syntax-checked text before using any review decision.
  // Only object keys are followed by a colon, even inside nested arrays.
  const scopes: Set<string>[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '{') scopes.push(new Set());
    else if (raw[i] === '}') scopes.pop();
    else if (raw[i] === '"') {
      const start = i;
      while (raw[++i] !== '"') {
        if (raw[i] === '\\') i++;
      }
      const end = i + 1;
      while (raw[i + 1] === ' ' || raw[i + 1] === '\n' || raw[i + 1] === '\t' || raw[i + 1] === '\r') i++;
      if (raw[i + 1] !== ':') continue;
      const key: string = JSON.parse(raw.slice(start, end));
      const keys = scopes[scopes.length - 1];
      if (keys.has(key)) throw new SyntaxError('Duplicate key in import JSON');
      keys.add(key);
    }
  }
  return value;
}

export type ImportSection = 'VR' | 'DM' | 'QR';

export type SourceRecord = Record<string, unknown> & { __sourceKey?: string };

export type ImportedAssetRole = 'question' | 'explanation' | 'source-capture';

// Only these fixed metadata keywords allow a hidden mark between letters.
// Each run becomes one optional marker, even when another run separates words.
const viewWord = (word: string) => word.split('').join('\\ufeff?');
const captureView = new RegExp('\\b(?:' + viewWord('capture') + '|' + viewWord('screenshot') + ')\\b');
const diagramView = (role: string) => new RegExp('^' + viewWord(role) + '(?:[ \\ufeff]+' + viewWord('diagram') + ')?$');
const questionView = diagramView('question');
const explanationView = diagramView('explanation');

// A manually edited approval must respect the same separation as the review
// screen. A view can rule out a role, but can never grant display permission.
export function conflictsWithView(view: string | undefined, role: ImportedAssetRole) {
  if (role === 'source-capture' || !view) return false;
  // A bare escape can consume the next letter when parsed as a terminal
  // command. Retain the original reading alongside the unstyled one.
  const plain = stripVTControlCharacters(view);
  return labelConflicts(view, role) || (plain !== view && labelConflicts(plain, role));
}

function labelConflicts(view: string, role: ImportedAssetRole) {
  const label = view.toLowerCase()
    .replace(/[-_\p{White_Space}]+/gu, ' ')
    .replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cc}]+/gu, '\ufeff')
    .trim();
  return captureView.test(label)
    || (role !== 'explanation' && explanationView.test(label))
    || (role !== 'question' && questionView.test(label));
}

export type AssetReview = {
  sourcePath: string;
  contentDigest: string;
  mediaReviewed: boolean;
  role?: ImportedAssetRole;
  note?: string;
};

export type ValidationEntry = {
  validated: true;
  sourceDigest: string;
  reviewedAt?: string;
  mediaReviewed?: boolean;
  assetReviews?: Record<string, AssetReview>;
  note?: string;
};

export type PendingValidationEntry = {
  validated: false;
  sourceDigest: string;
  mediaReviewed?: false;
  assetReviews?: Record<string, AssetReview>;
  note?: string;
};

export type ValidationManifest = {
  schemaVersion: 2;
  section: ImportSection;
  entries: Record<string, ValidationEntry | PendingValidationEntry>;
};

export type ImportedAsset = {
  path: string;
  contentDigest: string;
  role: ImportedAssetRole;
  view?: string;
};

// Check one question at a time. Copying a capture or solution to a
// different filename cannot make those same bytes safe to show in the stem.
export function hasConflictingAssetRoles(assets: Iterable<Pick<ImportedAsset, 'role' | 'contentDigest'>>): boolean {
  const roles = new Map<string, ImportedAssetRole>();
  for (const { contentDigest, role } of assets) {
    const previous = roles.get(contentDigest);
    if (previous !== undefined && previous !== role) return true;
    roles.set(contentDigest, role);
  }
  return false;
}

export type ImportedQuestion = {
  id: string;
  section: ImportSection;
  category: string;
  groupId?: string;
  renderer: 'single' | 'tfct' | 'yesno' | 'table';
  stimulus?: string;
  prompt: string;
  options?: Array<{ id: string; text: string }>;
  statements?: Array<{ id: string; text: string }>;
  statementExplanations?: Record<string, string>;
  table?: { caption: string; columns: string[]; rows: string[][] };
  correct: string | Record<string, string>;
  explanation: string;
  assets: ImportedAsset[];
  source: { ref: string; digest: string };
};

export type AuditRecord = {
  sourceRef: string;
  sourceDigest: string;
  eligible: boolean;
  reasons: string[];
  hasQuestionMedia: boolean;
  assets: Array<{ reviewKey: string; sourcePath: string; contentDigest: string }>;
};

export type ImportSummary = {
  total: number;
  imported: number;
  excluded: number;
  exclusionReasons: Record<string, number>;
};

export type ImportBundle = {
  schemaVersion: 3;
  generatedAt: string;
  section: ImportSection;
  questions: ImportedQuestion[];
  exclusions: Array<{ sourceRef: string; sourceDigest: string; reasons: string[] }>;
  summary: ImportSummary;
  provenance: {
    validationSchemaVersion: 2;
    validationManifestDigest: string;
    approvedSources: Record<string, string>;
    questionDigests: Record<string, string>;
    bundleContentDigest: string;
  };
};
