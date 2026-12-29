# Question-data checkpoint

Status: adapter implemented and verified; real import awaiting explicit human validation

Completed:

- Inventoried VR, DM and QR source schemas read-only and recorded metadata-only point-in-time counts.
- Confirmed that the sources contain automated completeness signals but no explicit human-validation field.
- Implemented digest-bound schema-2 human-review manifests and schema-3 private import bundles, structural validation, strict answer mapping, record-level plus per-asset media review, explicit asset roles, source/output path containment, private hashed exclusions and local-only asset copying.
- Every candidate asset starts as `mediaReviewed: false` with role `source-capture`. Import accepts only `question`, `explanation` or `source-capture`; missing roles remain non-rendered source captures, unknown roles fail closed, and source metadata never determines a role.
- Every candidate asset also records a SHA-256 digest of the reviewed file contents. Import approves exact bytes rather than a mutable path, and copied private filenames contain the full content digest.
- Moved the only permitted reviewed-media output from Vite `public/` to ignored `data/imported/assets/<section>/`. Private bundles now retain relative subdirectories such as `assets/dm/<hashed-file>` and the CLI rejects public/dist output.
- Existing ignored local candidate manifests remain entirely unvalidated and zero real records were imported. They use the prior schema and must be regenerated before human review rather than migrated into implicit approval.
- Schema-3 bundles carry a canonical `bundleContentDigest` over the full bundle payload. Runtime activation requires the matching out-of-band `MEDENTRY_TRUSTED_BUNDLE_DIGESTS` entry for every configured file; the validation-manifest digest remains sealed provenance and is not a runtime trust token.
- A separate read-only audit on 29 Dec 2026 identified 8 VR candidates in two complete passages from 14,466 records, 3,728 DM candidates from 5,307 and 5,822 QR candidates from 6,579. No real candidate was approved or imported. No manifest, source file or asset was changed.
- Nested VR captures require four siblings, exact option boundaries, matching answer and explanation review labels, matching choice text and no unresolved review flags. A malformed or duplicate sibling excludes the entire group. The importer checks every sibling approval before copying any media.
- The importer rejects malformed or duplicate choices, malformed extra statements and non-boolean media approvals. The synthetic importer/provider suite passed 67/67, focused ESLint and the Node TypeScript project passed.

Restart point:

1. Regenerate the ignored VR/DM/QR candidate manifests with the schema-2 audit command. Do not carry any prior approval forward automatically.
2. Have a human review the selected questions, including every member of any selected VR passage. Only approved records may have `validated: true` with the exact `sourceDigest`. For media, require record-level `mediaReviewed: true` and each asset's `mediaReviewed: true`. Keep `source-capture` unless a human explicitly chooses `question` or `explanation`.
3. Run the importer to ignored local output, inspect the hashed exclusions and normalised schema-3 contract, and record the printed trusted bundle digest.
4. Configure exactly one ordered `MEDENTRY_TRUSTED_BUNDLE_DIGESTS` value per ordered `MEDENTRY_IMPORTED_BANK_FILES` entry. Never substitute the validation-manifest digest. Regenerate legacy schema-2 bundles; the provider rejects them and the former validation-digest-only setting with migration guidance.
5. Keep reviewed relative media behind the attempt-scoped server route that rechecks role, attempt membership, real-path containment and regular-file status below `data/imported/assets/`; never use Vite `public/` or expose a source path.
6. Leave all other records excluded. Never infer approval from automated review flags or reuse old candidate manifests.

## Historical adversarial boundary audit checkpoint

Status at that checkpoint: **three release blockers were identified**. The provenance and media-serving findings were resolved by the later schema-3 trust and attempt-scoped authorization checkpoints; the public-evidence blocker remains. Provider/importer code was read-only during this audit.

Confirmed:

- Importer digest/media/role gates and provider schema/role/path/realpath checks fail closed under generated synthetic attacks.
- Bundle changes rotate the composite bank version; a stale unfinished attempt was rejected with 400 and remained deletable with 204.
- Production and GitHub Pages reject configured private bundles. Ordinary/public builds pass and contain no imported media.
- Imported directories and supplied credentials are absent from the tracked tree and Git history.

Historical findings:

1. The provider previously accepted a manually authored schema-1 bundle with no source digest/reference, validation linkage, summary or exclusions. Schema 3 now fails closed on the provenance envelope and separately configured full-bundle digest.
2. The GitHub repository is public and 18 proprietary reference/diff/local PNGs are already present on `origin/main`. Preserve evidence, but make the repository private and obtain explicit approval before moving/removing evidence or rewriting history.
3. `source-capture` and `explanation` asset URLs previously survived into public question payloads. The attempt-scoped route now permanently omits source captures and gates question/explanation roles by attempt state and membership.

Latest gates:

- TypeScript passed.
- Focused importer/provider Vitest passed 20/20.
- Both production builds passed with zero imported-media outputs.
- Production/public private-import guards passed.
- Playwright was not run.

## Historical sealed-boundary re-audit checkpoint

Status at that checkpoint: **structural seal and role projection had improved, but two data-boundary findings remained**. Both were resolved by the later schema-3 trust and attempt-scoped authorization checkpoints; the public-evidence blocker remains. Implementation stayed read-only.

Resolved/confirmed:

- Schema 1, schema 2 without provenance, unresealed question edits and forged summary counts are rejected.
- Active attempts expose only question-role assets.
- Submitted review exposes question and explanation assets, with source-capture omitted.
- Source-capture file requests return 404 through the new role allowlist.
- Focused tests pass 21/21; TypeScript and both production builds pass; `dist/` contains zero imported media.

Historical findings at that checkpoint:

1. The schema-2 seal was self-authenticating rather than approval-authenticating. Schema 3 now compares a canonical full-bundle digest with the separate runtime trust setting; private-key signing remains explicitly out of scope.
2. Explanation files were globally allowlisted before submission. The attempt-scoped route now requires matching submitted-attempt and question membership.
3. The public remote still contains the 18 proprietary evidence PNGs recorded in the prior audit. They were not modified or deleted.

Latest commands/results:

- `npm run typecheck` — passed.
- Focused importer/provider Vitest — 21/21 passed.
- Generated seal/API adversarial matrices — expected structural and role results; authenticity/timing gaps reproduced.
- Ordinary and GitHub Pages builds — passed, zero private media in output.
- Playwright — not run.

## Attempt-scoped media authorization checkpoint

Status: **implemented and server-verified with synthetic data; UI regex integration and browser execution remain with owning lanes**.

Contract:

`/api/attempts/:attemptId/imported-assets/:role/:section/:file`

Rules now enforced:

- current-bank active/transition: question role only and exact attempt membership;
- submitted: question/explanation only and exact persisted-review membership;
- source-capture: never;
- missing/wrong/stale attempt, wrong role/section/file or another attempt's asset: 404;
- realpath, regular-file, ignored-root and production/public guards preserved.

Verification:

- `npm run typecheck` — passed.
- `npm test -- --run tests/import/question-import.test.ts tests/unit/question-source.test.ts` — 22/22 passed.
- Focused server/provider/test ESLint — passed.
- Generated API authorization matrix — expected 200/404 results for active, submitted, stale, missing, wrong-section, unrelated-attempt and source-capture cases.
- Production and GitHub Pages private-import guards — passed.
- Playwright — not run.

Handoff:

- Exam and Review path allowlists must accept only the exact attempt-scoped grammar above; no query or fragment variant is part of the contract.
- Cryptographic approval signing remains a separate pre-production trust decision; this lane does not claim the structural seal proves human approval.
- Existing evidence PNGs were not changed or deleted.

## Schema-3 full-bundle trust checkpoint

Status: **full private bundle content is sealed and matched to a separate local trust value**.

- The schema-2 validation manifest remains the manual human-review input. Import emits a schema-3 bundle with `provenance.bundleContentDigest`, calculated canonically over questions, assets, approved source bindings, exclusions, summaries and remaining provenance.
- `MEDENTRY_TRUSTED_BUNDLE_DIGESTS` requires exactly one schema-3 bundle content digest per configured bundle, in identical order.
- Missing, malformed, mismatched and reordered values fail closed; matching values load.
- The import CLI prints the trusted bundle digest and the exact environment-setting handoff after writing the ignored bundle. The validation-manifest digest remains inside the bundle and must not be used as the runtime trust token.
- Legacy schema-2 bundles and a `MEDENTRY_TRUSTED_VALIDATION_DIGESTS`-only launch fail with explicit regeneration/migration guidance.
- Production/GitHub Pages rejection still takes precedence and passed direct checks.
- README and the data workstream document multi-bundle ordering and the operator trust boundary.

Latest gates:

- TypeScript — passed.
- Full synthetic-only Vitest — 62/62 passed; the focused importer/provider slice passed 49/49.
- Focused ESLint and diff check — passed.
- Startup, JSON round-trip, tamper, media-role, exclusion-seal and path-containment exercises — passed.
- Playwright — not run.

Remaining trust decision: this is an out-of-band local configuration check, not private-key signing. An operator who can deliberately rewrite both private files and the environment remains trusted. A private-key/external-authority design is explicitly deferred. The public evidence PNG blocker is unchanged.

## Reviewed-media immutability checkpoint

Status: **implemented and verified before any real import**.

- Unchanged source paths with post-review byte changes are excluded as `asset-content-digest-mismatch`.
- Identical approved bytes produce a stable content-addressed path.
- Changed, separately re-approved bytes produce a new digest-qualified path.
- Historical and current revisions coexist; neither import overwrites or removes the other.
- Existing path, role, realpath, private-output and attempt-serving safeguards remain in place.

Latest gates:

- TypeScript — passed.
- Focused importer/provider tests — 27/27 passed.
- Focused ESLint and diff check — passed.
- Playwright — not run.
