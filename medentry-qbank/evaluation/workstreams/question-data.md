# Question-data workstream

Updated: 27 Dec 2026

## Read-only source inventory

The authorised external VR, DM and QR exports were inspected without modifying source files. Only schema, counts and validation metadata are recorded here; no question text, answer, explanation, image or source identifier is tracked.

- VR is a passage-oriented object with nested raw question captures. The import/provider architecture now preserves complete passage groups, TFCT contracts, exact reachable counts and ordered whole-passage unit totals, but the current real export has no explicit format, correct answer, captured explanation, issue list or human-validation field, so none of its records are eligible for approval or import.
- DM and QR are deduplicated question arrays. They expose format, prompt/stimulus, choice or five-statement answers, captured-explanation status, outstanding `check` issues, tables/visual metadata, and source-capture image references.
- None of the three exports contains an explicit human-validation flag. An empty automated issue list is treated only as structural eligibility, never as approval to import.
- The exports were actively growing during inspection, so the following counts are a point-in-time snapshot rather than permanent totals.

| Section | Records audited | Structurally eligible | Excluded | Explicitly validated/imported |
| --- | ---: | ---: | ---: | ---: |
| VR | 13,674 | 0 | 13,674 | 0 |
| DM | 4,905 | 3,417 | 1,488 | 0 |
| QR | 2,254 | 2,157 | 97 | 0 |

DM exclusions include incomplete/ambiguous explanations, outstanding source checks, incomplete five-statement answers, unsupported formats, missing prompts and answers that cannot be mapped to an option. QR exclusions are primarily incomplete explanations or outstanding checks. All structurally eligible DM/QR records have source captures and therefore also require an explicit media review.

## Implemented private import boundary

- A candidate-audit command accepts array, keyed-object and nested-passage roots.
- Import requires a separate validation manifest entry with `validated: true` and an exact digest of the substantive source fields. Source changes invalidate prior approval.
- Single-choice answers are normalised to option IDs only when a letter or exact option text maps unambiguously. Five-statement records require exactly five `Yes`/`No` answers.
- Validation manifest schema 2 contains an `assetReviews` entry for every source image. Candidate entries bind the source path and SHA-256 content digest, begin with both record-level and per-asset media review disabled, and default to the non-rendered `source-capture` role.
- Imported assets require both record-level `mediaReviewed: true` and a digest-bound per-asset `mediaReviewed: true`. The per-asset source path and reviewed file-content digest must still match, and only the explicit roles `question`, `explanation` and `source-capture` are accepted. An omitted role remains `source-capture`; source view/visual metadata is never used to infer a render role.
- Reviewed assets must resolve by real path to regular files inside the authorised asset root and are copied only beneath ignored `data/imported/assets/<section>/` directories.
- Per-record exclusions retain only a hashed source reference, digest and reason codes in the private ignored bundle, so incomplete records remain traceable without source mutation or deletion.
- CLI bundles and reviewed media are both confined to ignored `data/imported/`, including protection against parent-directory symlink escapes. The importer rejects Vite `public/`, `dist/` and every other output root.
- Asset references emitted into a private bundle preserve their relative subdirectory, for example `assets/dm/<hashed-file>`. They are private data references, not browser-public URLs.
- Candidate manifests were generated locally for all three sections under the previous media contract. They mark every candidate unvalidated and contain no approval, but lack reviewed content digests and must be regenerated with the current schema-2 audit command before a human review begins. No proprietary question was imported.
- Import converts an approved schema-2 review manifest into a schema-3 private bundle. Schema 3 seals the complete canonical bundle with `provenance.bundleContentDigest`; it does not change the candidate manifest's manual-review schema.
- Complete imported VR groups are selected passage-atomically. Duplicate section IDs, overlapping/malformed groups and incomplete category slices fail closed; Bootstrap exposes only reachable exact counts and deterministic ordered cumulative unit totals. The exact selector matches a brute-force oracle over all 1,365 small synthetic group-size combinations. This is synthetic architectural verification only and does not make the current real VR export eligible.

## Current verification and operator handoff

- The canonical settled gate passes 99/99 unit tests across eight files; the focused importer/provider slice passes 60/60. These tests generate temporary, non-proprietary records and assets and do not read, copy or modify any existing question database.
- TypeScript, focused ESLint, canonical seal/tamper checks, path-containment checks and production/GitHub Pages guard checks pass.
- The local provider requires a schema-3 bundle plus the separately configured `MEDENTRY_TRUSTED_BUNDLE_DIGESTS` value. The validation-manifest digest sealed into the bundle is provenance only and is not accepted as runtime trust.
- All generated manifests, bundles and reviewed media remain under ignored `data/imported/`. Production/static builds continue to use committed synthetic fixtures and refuse configured private bundles before file resolution.
- Before any real import, regenerate schema-2 candidate manifests, then have a human reviewer approve individual digest-bound DM/QR entries, the record-level media gate and each asset review. Run the importer, record its printed schema-3 `bundleContentDigest`, and configure that exact value out of band. VR remains blocked until answers, explanations and explicit validation metadata are supplied.
- Zero real records are approved or imported. The settled integration gate additionally passes 122/122 server-browser, 3/3 built static-preview and 3/3 named visual workflows; no official mock attempt was started or consumed, and no commit, push or deployment was performed in this cycle.

## Historical independent provider/import boundary audit — 27 Dec 2026

This records an earlier provider contract and is retained only as chronology. Its schema-1/provenance and global-media findings were subsequently resolved by the schema-3 full-bundle trust and attempt-scoped media sections below. Scope was read-only for `server/question-source.ts`, `server/index.ts`, `src/types.ts` and all importer/provider implementation. Adversarial checks used generated synthetic records and operating-system temporary directories only. No source bank, real imported bundle, validation approval or private media was changed.

### Confirmed fail-closed boundaries

- Import validation schema 2, record digest matching, record-level media review, per-asset media review, exact reviewed source path and the three-role allowlist all fail closed in the focused synthetic suite. An invalid role is excluded and an omitted role remains `source-capture`; source `view` and visual metadata do not promote it.
- The provider accepts only bundle schema 1 and VR/DM/QR sections, rejects unknown roles, requires section-scoped private asset paths, and rejects bundle-file and asset-file symlink escapes after `realpath` resolution. Files must be regular files inside the configured ignored root.
- A generated adversarial provider run confirmed: wrong schema, unknown role, wrong-section asset path, external bundle symlink and external asset symlink were all rejected. Changing otherwise valid bundle bytes changed `local-import-*` bank version.
- A generated API exercise marked an active attempt stale, then observed a 400 fail-closed read with the bank-version error and a successful 204 delete. This supports the intended restart path for incompatible unfinished attempts; submitted attempts remain preserved separately.
- Enabling any configured private bundle with either `NODE_ENV=production` or `GITHUB_PAGES=true` failed before bundle resolution. Ordinary and GitHub Pages builds both passed with the current tree. The resulting `dist/` contained only HTML/CSS/JS and zero imported/private media paths.
- `data/imported/` and `public/imported-question-assets/` contain zero tracked files. The supplied authentication email and secret were absent from both the current tracked tree and all reachable Git history.

### Historical DATA-BLOCKER-01 — provider did not require importer provenance (resolved)

At this checkpoint, the provider validated the shape of a bundle but did not require or verify the importer contract's per-question `source.ref`/`source.digest`, validation schema version, summary or exclusions. A hand-authored schema-1 bundle containing no provenance was accepted by an actual synthetic `createQuestionSource` run.

The current provider now requires the schema-3 provenance envelope and matches its canonical `bundleContentDigest` to the separate runtime trust setting. The remaining operator-trust limitation is documented in the current schema-3 section below.

### DATA-BLOCKER-02 — retained proprietary captures are already public (critical)

The repository is currently public, and `origin/main` contains 18 tracked PNGs under `evaluation/reference/`, `evaluation/diffs/` and `evaluation/local/`. Retained Review/active-question imagery visibly contains proprietary question, answer or explanation material. Thus the broad requirement that no private content be tracked does **not** pass, even though imported-bank directories and credentials are clean and builds copy none of these files into `dist/`.

Do not delete or rewrite history autonomously: the user explicitly asked to preserve existing question images and a history rewrite is destructive. The safe owner decision is to make the repository private immediately, then move proprietary reference evidence to an ignored authorised local evidence store and remove it from current/history only with explicit approval and a recovery copy.

### Historical DATA-BLOCKER-03 — non-rendered captures were API-addressable (resolved)

At this checkpoint, the provider preserved `question`, `explanation` and `source-capture` entries in the public question asset array, and the guarded route was not attempt scoped.

The current attempt-scoped route omits `source-capture`, exposes only question media to active attempts, and exposes question/explanation media only to the matching submitted Review snapshot. Its current checks are documented below.

### Verification

- `npm run typecheck` — passed.
- `npm test -- --run tests/import/question-import.test.ts tests/unit/question-source.test.ts` — 20/20 passed.
- Generated adversarial provider matrix — expected result for all six path/schema/role/version checks; provenance-bypass reproduction accepted as documented.
- Generated stale-attempt API check — stale mark 204, stale read 400 with safe error, delete 204.
- Production and GitHub Pages private-import guards — passed.
- `npm run build` and `GITHUB_PAGES=true VITE_STATIC_DEMO=true npm run build` — passed; final public build contains no imported media.
- No Playwright was run.

## Reviewed-media content immutability — 27 Dec 2026

Per-asset approval is now bound to the SHA-256 digest of the reviewed file contents as well as its source path and explicit role.

- Candidate manifests record the current safe regular file's 64-character content digest while leaving `mediaReviewed: false`.
- Import reads the safely resolved file bytes, recomputes the digest and excludes the record with `asset-content-digest-mismatch` if the reviewed digest is missing, malformed or changed.
- The exact verified byte buffer is written, avoiding a path-only check followed by an unverified copy.
- Private filenames include the full content digest: `<source-ref>-<asset-index>-<sha256>.<extension>`.
- The same bytes produce the same path. Separately re-approved changed bytes produce a new path. Existing content-addressed files are verified and reused but never overwritten or removed, so submitted Review snapshots can continue resolving their historical media.
- Role, source-path, source realpath, regular-file, output confinement, ignored storage and attempt-scoped serving rules are unchanged.

Focused synthetic tests cover all requested cases: post-review byte changes are rejected; identical bytes reuse one stable path; re-approved changed bytes receive a new path; and old/new reviewed files coexist with their original contents. Combined importer/provider tests pass 27/27. TypeScript, focused ESLint and diff checks pass. No Playwright was run.

## Attempt-scoped imported-media authorization — 27 Dec 2026

The global render-asset allowlist was replaced with attempt-scoped authorization.

Client URL contract:

`/api/attempts/:attemptId/imported-assets/:role/:section/:file`

- `attemptId` is the server-created attempt UUID.
- `role` is exactly `question` or `explanation`.
- `section` is `vr`, `dm` or `qr`.
- `file` retains the existing allowlisted hashed filename and image extension.

The server projects this URL only while serialising an attempt. Private bundle and submitted review snapshots keep their internal role/path records, so authorization can compare the request against the exact question asset without trusting client parameters.

Authorization rules:

- Active or transition attempts must use the current bank version and can request only question-role media belonging to one of their question IDs.
- Submitted attempts can request question or explanation media only when the role/path belongs to a question in their persisted review snapshot.
- Missing, wrong or stale attempt IDs; wrong roles; wrong sections; paths from another attempt; unlisted files and every source-capture request return 404.
- The final file lookup still rechecks section, filename syntax, realpath containment and regular-file status below ignored `data/imported/assets/`.
- Production and GitHub Pages guards remain unchanged and passed after the authorization change.

A generated API exercise confirmed:

- active question media 200;
- active explanation 404;
- source-capture 404;
- missing attempt 404;
- wrong section 404;
- unrelated attempt 404;
- stale attempt 404;
- submitted question and explanation media 200;
- submitted source-capture absent from the payload and 404 when requested directly.

The focused provider test now pins the exact URL grammar and checks active, transition, submitted, stale, wrong-attempt, wrong-role, wrong-section, wrong-file and non-member-question decisions. TypeScript, focused ESLint and the combined importer/provider suite pass; the suite now has 22 passing tests. Playwright was not run in this data/server lane. Exam and Review must accept the exact new path grammar in their own integration lanes before browser rendering is considered verified.

The schema-3 boundary now compares the full canonical bundle against a separately configured `MEDENTRY_TRUSTED_BUNDLE_DIGESTS` value. This closes the earlier local-only reseal bypass when bundle files and trusted configuration are controlled separately. It remains an out-of-band digest check rather than private-key signing; an operator who can deliberately rewrite both the files and environment remains trusted. The public-repository evidence PNG blocker is unchanged.

## Schema-3 out-of-band bundle trust — 27 Dec 2026

The accidental-approval bypass is now closed with a separate local configuration channel:

`MEDENTRY_TRUSTED_BUNDLE_DIGESTS`

- The value is a comma-separated list containing exactly one 64-character schema-3 `bundleContentDigest` for each comma-separated `MEDENTRY_IMPORTED_BANK_FILES` entry.
- Bundle and digest order is significant. Missing, extra, malformed, mismatched or reordered values fail before the provider becomes active.
- After creating a private bundle, the importer CLI prints its full bundle-content digest and an instruction to copy it into the trusted setting. The digest is metadata only; no question, answer, explanation, source path or asset content is printed.
- The provider requires schema 3 and validates provenance shape, source mappings, transformed-question seals, sealed exclusions/reason summaries and the canonical full-bundle digest before comparing the separately configured value. The embedded validation-manifest digest remains provenance and is not accepted as the runtime trust token.
- Legacy schema-2 bundles and a legacy `MEDENTRY_TRUSTED_VALIDATION_DIGESTS`-only configuration fail with migration guidance. The source must be re-imported through the current contract; old approval is never promoted automatically.
- Production and GitHub Pages refusal remains earlier than local trust validation, so a private bundle cannot be enabled there even when a digest is configured.

The synthetic provider suite covers missing, mismatched, reversed and matching trust lists. Matching multi-bundle configuration loads each section; invalid forms fail closed. Direct startup exercises also confirm that a configured bundle without the trust setting fails before activation, while production and GitHub Pages retain their stronger refusal.

Threat boundary: this prevents a bundle from loading when any canonical question, asset binding, exclusion, summary or provenance content differs from the separately approved bundle digest. It is deliberately not a private-key signing system. An operator with authority over both private files and environment configuration can recompute and replace the digest; authenticated signing or an external configuration authority is required if that operator model is unacceptable for production.

Verification after the change:

- `npm run typecheck` — passed.
- Full synthetic-only Vitest — 62/62 passed; focused importer/provider tests — 49/49 passed.
- Focused provider/importer/test ESLint — passed.
- Missing/mismatched trust, full-bundle tamper, JSON round-trip, production-guard precedence and GitHub-Pages-guard precedence exercises — passed.
- No Playwright was run.

## Sealed-boundary re-audit — 27 Dec 2026

This historical pass re-audited the then-current schema-2 seal and role-aware asset serving read-only. Its attack results are retained as chronology; the later schema-3 full-bundle trust section above supersedes its runtime-trust conclusions. It used generated synthetic bundles, files and API attempts only. Existing authorised evidence PNGs were not changed or removed.

### Requested attack matrix

| Attack / boundary | Observed result |
| --- | --- |
| Hand-authored schema-1 bundle | Rejected |
| Schema-2 bundle without provenance | Rejected |
| Question text changed after sealing | Rejected by question digest |
| Forged summary counts | Rejected as inconsistent |
| Source-capture direct asset request | 404, even while the file exists |
| Active attempt asset payload | Only `question`; no explanation or source-capture path |
| Submitted Review asset payload | `question` and `explanation`; no source-capture path |
| Explicit question/explanation asset request | 200 |
| Ordinary and GitHub Pages builds | Passed; zero imported/private media paths in `dist/` |

The focused importer/provider suite passed 21/21 and TypeScript passed. A generated live API exercise confirmed the payload and HTTP results above; no browser or Playwright run was needed.

### Historical DATA-BLOCKER-01 update — superseded by schema-3 full-bundle trust

The schema-2 envelope closes accidental post-import edits: it binds each question object, imported/excluded counts, approved-source mapping and manifest-digest shape. The earlier schema-1/no-provenance bypass is resolved.

The seal is not authenticated, however. `validationManifestDigest` is checked only as a 64-character hexadecimal value; the provider has no approved manifest or trusted signature against which to compare it. `approvedSources` and `questionDigests` are stored beside the bundle. Two generated attacks were accepted:

1. a completely hand-authored schema-2 bundle with self-generated source, manifest and question digests;
2. a sealed bundle whose question was edited and whose local `questionDigests` value was recomputed, without any validation manifest being available.

At that checkpoint the boundary detected unintentional corruption but could not prove a separate approval. Schema 3 now seals the complete bundle and requires the matching out-of-band bundle digest. The remaining operator-trust limitation is the absence of private-key signing, as documented above.

### DATA-BLOCKER-03 update — source-capture and payload leakage resolved

`publicQuestion` now sends only `question` assets to active attempts. Submitted review projection sends only `question` and `explanation`. The server builds its serving allowlist from those two render roles, so a direct request for an existing `source-capture` returned 404. This resolves the prior source-capture payload/serving finding.

The submitted Review path now carries explanation media and `ReviewAssets` has a role-filtered explanation renderer. The generated API run confirmed the explanation file returns 200. Browser rendering remains unverified because Playwright was intentionally not run.

### DATA-BLOCKER-04 — explanation media is reachable before submission (high)

The asset allowlist is global to the loaded bank, not scoped to an attempt or its status. During an active attempt, before submission, a direct request for the explanation-role asset returned 200 even though the active JSON correctly omitted that URL. Imported asset names are deterministic from the source reference and asset index, while the imported question ID exposes the same source reference, so path omission is not an authorization boundary.

Serve explanation media only through an attempt-scoped endpoint that verifies the attempt is submitted and contains the corresponding question. A short-lived server-issued token tied to attempt/question/role is another option. Keep question-role files available during active solving and source-capture permanently unavailable.

### Public evidence status

The earlier critical public-repository finding is unchanged: authorised proprietary evidence PNGs remain on the public remote. This re-audit did not delete, move or rewrite them, as instructed. Production builds remain clean because none of those evidence directories or ignored imports is copied into `dist/`.

### Re-audit verification

- `npm run typecheck` — passed.
- `npm test -- --run tests/import/question-import.test.ts tests/unit/question-source.test.ts` — 21/21 passed.
- Generated seal attacks — legacy, missing provenance, unresealed edit and forged summary rejected; self-authored/recomputed seals accepted as documented.
- Generated API role exercise — active question only; source-capture 404; explanation available in submitted review; explanation direct request before submission 200.
- `npm run build` and `GITHUB_PAGES=true VITE_STATIC_DEMO=true npm run build` — passed; final `dist/` has only HTML/CSS/JS and zero imported/private media paths.
- No Playwright was run.
