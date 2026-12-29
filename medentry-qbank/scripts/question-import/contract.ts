export type ImportSection = 'VR' | 'DM' | 'QR';

export type SourceRecord = Record<string, unknown> & { __sourceKey?: string };

export type ImportedAssetRole = 'question' | 'explanation' | 'source-capture';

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
