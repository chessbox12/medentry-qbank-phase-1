# Autonomous independent QA

Updated: 29 Dec 2026 — active-question evidence-status audit

## Scope selected

QA continued `P0-PRA-001`, the highest-priority claimed match with fresh implementation/test changes and retained reference evidence. The higher-listed active-question items do not yet have selected-state or transition reference evidence, so this cycle did not convert local behaviour into a parity claim.

No implementation, shared test, root tracker, question database, official mock, deployment or external state was changed.

## Evidence audited

- Retained reference: `evaluation/reference/practice-category-live.png`, 1440 × 1130.
- Current local capture: `evaluation/local/practice-category.png`, 1440 × 1130, generated 27 Dec 2026.
- Current local-only timing captures: `evaluation/local/practice-time.png`, 1280 × 938, and `evaluation/local/practice-untimed.png`, 1280 × 932.
- Fresh worker assertions: `tests/e2e/practice.spec.ts`.
- Practice worker checkpoint, visual manifest, comparison script and the current `P0-PRA-001` queue entry.

The Category pair uses the same viewport and equivalent unfinished-attempt state. Visual inspection confirmed aligned shell/content geometry. A read-only independent recomputation reproduced mean absolute RGB difference `3.72` and changed-pixel percentage `7.93%`; only the declared account-identity region at x=1120–1439, y=0–55 is excluded, and no content region is masked. The Category matched-state claim is supported.

## Findings

### QA-P0-PRA-01 — Timed/untimed visual parity is claimed beyond the retained evidence

`PARITY_MATRIX.json` marks `PRACTICE-03` visually `matched`, and `REFERENCE_INVENTORY.md` marks both timed and untimed states visually `verified`. The retained evidence does not support those final statuses:

- the visual manifest contains only the Practice Category comparison;
- the timed and untimed files are local-only captures with different full-page heights;
- no paired timed/untimed reference screenshot is present in `evaluation/reference/`;
- `BUG_QUEUE.json` simultaneously says matching retained visual references for timed, untimed and Start-transition states are still required before `P0-PRA-001` can be resolved.

This is an evidence/status inconsistency, not proof of a rendered implementation defect. Keep Category `matched`; report timed/untimed visual parity as `partial` until same-state, same-viewport reference/local pairs are retained and independently compared.

### QA-P1-PRA-02 — The Practice checkpoint misstates the fixture clamp

The Practice checkpoint says the test clamps 999 units to a synthetic “11-unit / 44-question maximum.” The actual test expects the input to clamp to `2` units and `8 Questions`; the current VR fixture count is 11 questions and the four-question unit size permits only two complete units. The implementation/test are internally consistent, but the checkpoint description should be corrected so it is not treated as evidence for a 44-question fixture.

### QA-P1-PRA-03 — Exact breakpoint coverage was missing from the new focused test

The authorised measurements identify the desktop/mobile shell transition specifically at 769 → 768 → 767 CSS pixels. The worker test checks 768 and 390 for Category, while the shared Subtest test checks 800 and 768. Neither independently pins both sides of the exact boundary.

`tests/e2e/qa.spec.ts` adds a black-box Category assertion at 769, 768 and 767. It checks the observed desktop/mobile shell switch, Practice surface geometry, Category card width, horizontal rail reflow and zero document overflow without starting an attempt.

## Verification

- `npx eslint tests/e2e/qa.spec.ts` — passed.
- `npx playwright test tests/e2e/qa.spec.ts tests/e2e/practice.spec.ts --list` — passed; two tests discovered.
- `git diff --check -- tests/e2e/qa.spec.ts evaluation/workstreams/autonomous-qa.md orchestration/checkpoints/qa.md` — passed.
- Read-only visual metric recomputation — passed and reproduced all three recorded values; Practice Category is `3.72 / 7.93%` at 1440 × 1130.
- Manual image audit — Category reference/local viewport and state match; local timed/untimed captures have no paired retained reference.
- Focused browser execution — blocked before assertions. The sandbox denied the `tsx watch` IPC socket with `EPERM`; a direct-loader fallback also confirmed localhost listener denial. This is an environment blocker, not an application failure.

## Queue recommendations

1. Keep `P0-PRA-001` in progress. Preserve Category as matched, but downgrade timed/untimed visual status to partial until paired reference evidence exists.
2. Run `tests/e2e/qa.spec.ts` and `tests/e2e/practice.spec.ts` in the integrator environment that permits the fixture API and Vite listeners. Do not weaken the exact breakpoint assertions without new live evidence.
3. Correct the Practice checkpoint’s unit-clamp description from 11 units / 44 questions to 2 complete units / 8 questions from the current 11-question fixture.
4. Retain same-state timed, untimed and failed/successful Start reference/local pairs at explicitly recorded CSS viewport and zoom before resolving the queue item.

## Precise restart point

Start with `npx playwright test tests/e2e/qa.spec.ts tests/e2e/practice.spec.ts`. If both pass, obtain or locate authorised paired timed/untimed reference evidence and audit it at the same viewport/state as the current local captures. If either test fails, report the first observable geometry or interaction failure; do not modify implementation from the QA role.

## Parallel integration audit — 27 Dec 2026

This continuation audited the combined Practice, Questions, Results/Review, Mocks/History, private-import and sidebar changes without repairing implementation or executing Playwright. Questions, Mocks/History and sidebar remain correctly labelled partial or unverified where equivalent reference evidence is missing. Four integration boundaries still lacked black-box coverage, so QA added five focused workflows in `tests/e2e/qa.spec.ts`.

### QA-P1-PRA-04 — persisted category state is cast, not validated

`Practice` validates the stored section value, but still casts the JSON-decoded `practice-categories` value to `string[]`. A legacy object or string reaches `selectedCategories.every(...)` and can crash the Practice route before the new conditional redirect runs. A valid array containing a category from another subtest must also return to Category rather than bypassing setup.

QA now supplies both malformed-object and cross-subtest storage states and requires `/practice/time` to recover at `/practice/category` with a rendered Category heading. This test is expected to fail until the Practice owner validates the decoded value as an array of strings.

### QA-P1-REV-05 — desktop nowrap correction lacks mid-width containment evidence

The retained 1440 px reference supports a single-line Mai prompt/action, but the new rule keeps the prompt unbreakable at every width above 768 px. Between 769 and 1024 px the answer pane is far narrower, so the prompt, avatar and fixed action can exceed the card or create horizontal answer-pane overflow.

QA now checks the Review help card at 1440, 1024, 900, 769, 768 and 390 without refreshing. The prompt and action must remain ordered inside the card and the answer pane must have no horizontal overflow. The owning worker should use a content-driven breakpoint or flexible prompt rule if this fails; the 1440 reference assertion must remain intact.

### QA-P2-MOCK-02 — mock instructions have no focus containment/restoration test

The dialog auto-focuses `GOT IT`, but the implementation has no focus trap or explicit trigger restoration. Its Escape handler is attached to the backdrop, so Escape can also stop working after Tab moves focus behind the overlay. QA now requires Tab to remain in the one-control dialog and Escape to close it while restoring focus to `How to use mocks`.

### QA-P2-SIDEBAR-02 — direct-route coverage did not prove shell-link wiring

The sidebar worker correctly keeps all destination bodies `unverified`, and shared routing/link wiring is now present. Its focused test enters every destination by URL, however, so a broken `Shell` mapping could still pass. QA now clicks Calendar, Chat with Mai, Learn, Skill Trainers and Community through the actual desktop sidebar and verifies each observed route and heading. Mobile non-QBank navigation remains unverified and is not claimed.

### QA-P0-DATA-02 — private adapter is safe at the synthetic boundary but real integration remains pending

The data worker resolved its transient table-row type failure. Stable re-verification now passes typecheck, ESLint and all six synthetic import tests. Static review confirms that single-choice answer text/letters map to generated option IDs, five-statement values are constrained to Yes/No, copied media requires explicit review, source/output symlink escapes are rejected and CLI outputs are confined to ignored local directories.

This does not complete `P0-DATA-001`: no authorised source bank has been inventoried in the workstream, no real validated record has been imported, and the adapter is not wired into the server/question provider. The data workstream/checkpoint still say `not started` despite the implemented adapter and must be updated before handoff. Keep the queue item in progress and do not claim that VR/DM/QR content is integrated from the synthetic contract alone.

### Evidence and tracker drift

- Static counting finds 26 browser workflows: 11 shared, 5 QA, 3 Questions, 2 Review, 2 Mocks/History, 2 sidebar and 1 Practice. `TEST_RESULTS.md` still describes the older 19-test discovery and cannot accept this worktree.
- Results/Review screenshots remain stale relative to the rendering sources.
- Timed/untimed Practice still has no paired retained visual reference.
- The sidebar checkpoint still says shared wiring is pending even though `App.tsx`, `Shell.tsx` and `main.tsx` now contain it; update the checkpoint only after the focused tests run.
- No active-question selected/corrected, keyboard, final-question or SJT parity claim is supported by current reference evidence.

## Verification for this continuation

- `npx eslint tests/e2e/qa.spec.ts` — passed.
- QA-owned `git diff --check` — passed.
- `npm run typecheck` — passed after the question-data worker stabilised.
- `npm test` — passed: 8 tests total, including 6 synthetic private-import tests.
- Import/QA focused ESLint — passed.
- Playwright — intentionally not run from QA. Integrator command after implementation blockers are repaired: `npx playwright test tests/e2e/qa.spec.ts tests/e2e/practice.spec.ts tests/e2e/review.spec.ts tests/e2e/mocks.spec.ts tests/e2e/sidebar.spec.ts tests/e2e/questions.spec.ts`.

## Local question-provider boundary audit — 27 Dec 2026

This pass independently reviewed the opt-in provider in `server/question-source.ts` and its synthetic unit coverage. No implementation, provider test, source bank, imported bundle, asset, root tracker or browser test was changed, and Playwright was not run.

### Boundaries that are supported

- With no configured bundle, the provider selects only the committed synthetic fixtures and retains the fixture bank version.
- Configured bundle files are resolved by real path, must be regular files inside `data/imported/`, and cannot escape through an absolute path or symlink.
- The client-side static demo continues importing `server/fixtures.ts`, not the private provider. The server sends active questions through `publicQuestion`, which removes answers and explanations before submission.
- The explicit `npm start` path sets `NODE_ENV=production`, so enabling `MEDENTRY_IMPORTED_BANK_FILES` there fails closed.
- Imported bundle bytes produce a deterministic content digest, and imported content is not selected for the separately labelled rehearsal definitions.

These controls are necessary but not sufficient for provider acceptance. The following reproducible gaps must remain queued.

### QA-P0-DATA-03 — imported sections make same-section fixture rehearsals unresolvable

For a section with an imported bundle, `activeMap` contains imported questions and deliberately removes that section's fixture questions. The exported `rehearsalQuestionIds` still returns those removed fixture IDs, while every lookup, response payload and score uses the imported-only `questionById`. Consequently, starting a DM Subtest Mock or the DM portion of a Full Mock after enabling a DM import creates an attempt containing fixture IDs that resolve to no questions and contribute no possible score. Existing active fixture Practice attempts in that section are broken by the same lookup change.

A synthetic read-only reproduction returned:

`{"importedIds":["imported-synthetic-dm"],"fixtureRehearsalId":"fx-dm-01","fixtureResolvable":false}`

The unit test checks only fixture fallback in a *different* section, so it does not exercise this integration boundary. The provider must keep fixture records resolvable while limiting imported records to Practice eligibility, and coverage must create/score a rehearsal for an imported section.

### QA-P0-DATA-04 — renderer schemas and validation provenance do not fail closed

The loader checks required text and broad renderer names, but does not enforce renderer-specific answer integrity. A synthetic bundle with duplicate option IDs `A, A` and `correct: "Z"` loads successfully. It likewise permits empty option/statement arrays, a string answer for `yesno`, an object answer for `single`/`table`, statement-answer keys or values that do not match the statements, and table rows whose widths do not match the columns.

The provider also ignores and does not require the import contract's `source`, `assets`, summary or exclusion metadata. It therefore cannot distinguish importer output from a manually placed schema-shaped JSON file. Explicit environment opt-in protects the default build, but it does not prove that every enabled record passed the digest-bound validation workflow.

Require unique non-empty renderer inputs, correct-answer membership and exact renderer-specific shapes. Require enough importer provenance to reject ad-hoc bundles at the provider boundary. Add negative unit cases for each renderer, duplicate question/option/statement IDs, fixture-ID collisions, wrong schema/section and path/symlink escapes.

### QA-P0-DATA-05 — ignored imported media can still enter a public static build

The importer copies approved media under `public/imported-question-assets/`. Git ignore prevents a commit but does not prevent Vite from copying files in `public/` into `dist/`. The production/GitHub guard is evaluated only when `server/question-source.ts` is imported; the static Vite build uses `src/demoApi.ts` and never evaluates that guard. Therefore a later local static build can package proprietary images even though its question data remains synthetic.

The ignored asset directory is currently empty, so no current asset disclosure was observed. Before any real media import, store/serve private media outside Vite's public directory or add a build preflight that fails whenever private assets are present. Exercise that safeguard in a generated synthetic build test.

### QA-P1-DATA-06 — bank versions neither cover all active data nor protect persisted attempts

`local-import-*` hashes only raw imported bundle bytes. It omits `FIXTURE_BANK_VERSION`, even though fallback sections and every rehearsal depend on fixtures. A fixture/rehearsal change can therefore leave the reported bank version unchanged. Conversely, when an imported bundle changes, saved attempt rows retain their old `bank_version` and question IDs, but `attemptFromRow`, scoring and retry always use the new singleton lookup without checking compatibility. Removed IDs are silently dropped and can undercount possible scores.

Include the fixture version in the composite version and define a fail-closed persisted-attempt policy: retain a versioned resolver/snapshot, or reject/migrate incompatible active attempts explicitly. Add restart-style unit/integration coverage for unchanged data, fixture changes, import changes and stale attempt IDs.

### QA-P1-PRA-07 — imported categories cannot drive the Practice setup

The provider exposes counts but not categories. `/api/bootstrap` still labels them `fixtureCounts`, and `Practice.tsx` validates the user's choice against a hard-coded fixture category list. A valid imported question with any other category can appear in the provider count but cannot be selected through the UI; requests made with a hard-coded category then fail with `No eligible questions are available`.

Expose active section/category metadata from the provider and make Practice count/category controls consume the same source used by attempt composition. Retain the static demo's fixture metadata separately.

### QA-P1-DATA-08 — imported image metadata is discarded before rendering

The import contract emits validated `assets`, but `question()` reconstructs a `ReviewQuestion` without `assets` or `source`. The public/review question types and renderer therefore cannot display imported question images. This is safe against accidental metadata exposure, but it means the requested validated image integration is not implemented and must not be marked complete.

Define a public-safe asset model, preserve only reviewed renderable paths, and verify image questions in active and review states with generated synthetic media before loading real data.

### Verification and queue recommendations

- `npm run typecheck` — passed.
- `npm test -- --run tests/unit/question-source.test.ts tests/import/question-import.test.ts` — passed: 10 tests across two files.
- `npx eslint server/question-source.ts tests/unit/question-source.test.ts` — passed.
- Isolated synthetic provider reproduction — confirmed the unresolvable rehearsal ID and acceptance of an invalid correct option plus duplicate option IDs.
- Playwright — intentionally not run.

Keep `P0-DATA-001` in progress. Treat `QA-P0-DATA-03`, `QA-P0-DATA-04` and `QA-P0-DATA-05` as acceptance blockers before enabling a real bundle. Then cover version/persisted-attempt compatibility, dynamic Practice metadata and reviewed media rendering. The focused integrator command after corrections is `npm run typecheck && npm test -- --run tests/unit/question-source.test.ts tests/import/question-import.test.ts && npx eslint server/question-source.ts tests/unit/question-source.test.ts`.

## Calendar functional-partial audit — 27 Dec 2026

This pass independently reviewed the new Calendar shell, its owning test and responsive styles. The implementation remains correctly marked `functional-partial`; no visual-match claim is made. No page implementation, shared route, account data, tracker or reference evidence was changed, and Playwright was not run.

### QA-P1-CAL-01 — isolation is supported in source but needed a black-box data boundary

Static inspection found no copied event/resource records, account identity, event API, connected-service call or event mutation handler in the Calendar implementation. The 42 cells are generated only from the browser date, Resources controls are disabled, the boundary says personal events are not loaded, and there are no create/edit/move/delete controls. The existing owning test asserted the boundary copy and absence of a create/add button, but did not prove that cells contain dates only or that interaction triggers no event/resource request.

The QA workflow now requires every cell to contain only a one- or two-digit date, forbids links/buttons within the grid, forbids create/add/edit/move/delete/schedule controls across the Calendar surface, and records XHR/fetch traffic while navigating views. Only the existing QBank `/api/bootstrap` request is permitted. This assertion still requires integrator execution before isolation can be called browser-verified.

### QA-P1-CAL-02 — Month, Week and Today states are truthful but exact transitions were under-specified

The source keeps pressed states aligned with the rendered body: Month renders the semantic month table; Week removes that table and displays an explicit `Week view is not yet verified` status rather than an invented week; month navigation from the Week boundary resets the selected state to Month; Today returns to the current month and becomes disabled there. This is a truthful partial implementation of the observed controls.

The owning test checked only that a month label changed, which could pass for the wrong month or year. QA now derives the browser's `en-GB` previous/current/next labels and requires exact transitions, exact table labelling, Today enabled/disabled state, reciprocal Month/Week `aria-pressed` values and the grid/boundary swap. No account-specific event is created or moved.

### QA-P2-CAL-03 — responsive coverage omitted one side of the shell breakpoint and control visibility

The owning responsive test covers 1024, 768 and 390 pixels without refresh and checks document overflow, but omits the 769-pixel desktop side and only proves that the heading survives. The earlier QA shell-link workflow does click Calendar through the real sidebar, but did not assert its active-link state.

QA now checks the active Calendar link at desktop width and dynamically resizes through 1024, 769, 768, 480 and 390 pixels. At each width the month heading, both navigation buttons and Month/Week controls must remain visible with no document-level horizontal overflow. Internal table scrolling remains allowed on narrow screens; this is functional containment coverage, not evidence of visual parity.

### Outcome and verification

No new implementation defect was proven by static inspection. Calendar should remain functional-partial and visually unverified until the QA and owning workflows execute and a same-viewport Calendar reference capture is retained.

- `npm run typecheck` — passed.
- `npx eslint tests/e2e/qa.spec.ts` — passed.
- QA test diff check — passed.
- Current static browser-workflow count — 30: 11 shared, 6 QA, 4 sidebar, 3 Questions, and 2 each for Practice, Review and Mocks/History.
- Playwright — intentionally not run.

Integrator command: `npx playwright test tests/e2e/qa.spec.ts tests/e2e/sidebar.spec.ts`. If the isolation assertion observes any request other than `/api/bootstrap`, classify the endpoint before changing the allow-list; do not hide a Calendar/event/resource call.

## Question-provider remediation re-audit — 27 Dec 2026

This pass re-audited the provider after the integrator's safety and metadata changes. No implementation, source bank, imported bundle, root tracker or browser test was changed. Playwright was not run.

### Confirmed remediations

- **Same-section rehearsals:** imported sections now replace only Practice eligibility. The lookup map retains every fixture, so fixture IDs selected by Subtest/Full rehearsals remain resolvable. The provider unit test now pins `fx-dm-01` after enabling a synthetic DM bundle.
- **Single-choice and five-statement answers:** single/table choices must contain at least two unique option IDs and the string answer must name one of them. Five-statement questions require five statements and five `Yes`/`No` answer entries whose keys come from those statements. The earlier duplicate-option/out-of-set-answer reproduction is now rejected.
- **Composite version (current implementation):** local import versions hash `FIXTURE_BANK_VERSION` with the ordered canonical semantic question payload. Bundle timestamp, formatting, key order and asset-path noise do not rotate the version; observable question/asset order and actual content or approved asset-byte changes do.
- **Stale mutation protection:** unfinished rows with another bank version are no longer expired, loaded, patched, submitted or moved between full-mock sections. Mock creation also does not resume an old-version row. Deletion remains possible.
- **Dynamic Practice metadata:** server and static-demo bootstrap payloads now expose active categories; Practice validates and renders those categories rather than its fixture list. Focused owner coverage exercises a synthetic bootstrap category.
- **Private media placement:** importer CLI output confines bundles and reviewed media below ignored `data/imported/`; it rejects the former public output. The provider rewrites validated local asset references to an API URL and now verifies that the referenced file exists inside the ignored imported root.
- **Opt-in serving:** the asset endpoint is disabled for the fixture source, restricts sections and filename extensions, resolves real paths inside the private root, and responds with `private, no-store` under an enabled local import.
- **Ordinary public build:** with the current empty legacy public-asset path, the production Vite build passes and contains no imported media.

The main provider selection and answer-integrity blockers are resolved, but the remaining items below prevent declaring media/table integration complete.

### QA-P1-DATA-10 — table structure still accepts empty and ragged tables

Renderer validation was tightened for options and answers, but the `table` branch only rejects blank values in rows that exist. It does not require at least one column, at least one body row or a body width equal to the column count. An isolated synthetic bundle with `table: { caption: "", columns: [], rows: [] }`, two valid choices and a valid answer still loads successfully (`emptyTableAccepted: true`). Ragged rows also pass when all present cells are non-empty.

This is reachable from the importer because `tableFrom` does not validate consistent source-row widths. Require non-empty columns/rows and `row.length === columns.length`; add provider and importer negative cases before claiming table-question compatibility.

### QA-P1-DATA-11 — private image URLs are carried but never rendered

The provider now preserves reviewed asset metadata as guarded `/api/imported-assets/...` URLs, so the previous metadata-discard defect is partially resolved. However, neither active `QuestionView` nor Review reads `question.assets`; a repository-wide search finds asset consumption only in the provider unit test. A validated image question therefore behaves like a text-only question even though the API supplies its media.

Add a deliberately scoped active/review media component with useful alt text and containment, then cover it using generated synthetic images. Do not use real proprietary media in committed browser tests.

### QA-P1-DATA-12 — resolved: legacy public-asset symlinks fail the build

This was an earlier finding, not a current blocker. The Vite preflight now treats every directory entry—including file and directory symlinks—as content and refuses the production build before Vite can follow it. Generated local-exposure tests cover both direct files and symlink entries. The supported importer continues to keep reviewed media below ignored private `data/imported/` only.

### QA-P1-DATA-13 — stale attempts are API-blocked but still advertised as resumable

`/api/bootstrap` intentionally returns stale unfinished rows, but it does not identify them beyond the already-present `bankVersion`. Practice, Mocks and History do not compare that value with the current bootstrap version. They still render `CONTINUE` for stale attempts and route into an endpoint that now rejects them. Full Mock's launch helper can likewise choose a stale unfinished row client-side even though server-side mock creation correctly ignores it.

The integrity objective is met—the stale attempt cannot be scored or mutated—but the UI affordance is false. Mark stale rows as incompatible using `attempt.bankVersion !== data.bankVersion`, offer the existing deletion/restart path, and exclude them from resume/continue selection. Add non-browser API coverage for GET/PATCH/submit/section blocking and browser coverage for the stale-row recovery state.

### Coverage still missing at the new API boundary

The provider unit test proves asset URL rewriting but does not exercise the Express route, fixture-source 404 behavior, private cache header, traversal/extension rejection, missing-file response or a successful synthetic byte response. Stale-bank guards are likewise source-reviewed but have no automated API test. These are test gaps rather than newly observed data disclosures.

### Re-verification

- `npm run typecheck` — passed.
- `npm test` — passed: 15 tests across three files.
- Focused provider/server/importer/Practice/Vite ESLint — passed.
- `npm run build` — passed; no legacy public assets are currently present.
- Isolated synthetic table reproduction — confirmed an empty table is still accepted.
- Installed Vite copy implementation audit — confirmed its public-directory copy follows symlinks that the preflight ignores.
- Playwright — intentionally not run.

Keep `P0-DATA-001` in progress. The original broken rehearsal lookup, single-choice validation, dynamic category and normal private-output blockers may be closed after integrator review. Retain table validation, actual image rendering, symlink-safe build refusal, stale-attempt UX and direct API tests as explicit remaining work. Non-browser integrator gate: `npm run typecheck && npm test && npm run lint && npm run build`.

## Active-question evidence-status audit — 29 Dec 2026

This cycle continued `P0-QS-001`, the highest-listed unresolved P0 with retained renderer evidence. It audited the current Questions claims and the authorised/local VR raster pair without changing implementation, shared tests, root trackers, source data or browser state. No official attempt was opened or consumed, and Playwright was not run.

### Static VR evidence supported by the current pair

The authorised reference and current local capture are both 1600 × 1000 and represent an unanswered, timed, split-pane VR question. A read-only pixel audit reproduced the same fixed geometry in both files:

- `#2b6ca5` header at y=0–51;
- one white separator row at y=52;
- `#80aee1` utility bar at y=53–86;
- question body beginning at y=87;
- `#006daa` divider at x=956–963 and y=89–963;
- white inset at y=964 and `#2b6ca5` footer at y=965–999.

The local capture was regenerated after the current Questions source/style edits. This supports the retained unanswered VR canvas and divider placement. It is not a whole-screen pixel-diff acceptance pair: the isolated fixture intentionally has different question copy, option count, timer, attempt count and account-safe title values. More importantly, neither image observes answer selection/correction, keyboard behavior, calculator-open state, divider interaction, Navigator transitions or a successful terminal destination.

### QA-P0-QS-14 — active VR/QR functional `matched` statuses exceed the reference evidence

`PARITY_MATRIX.json` defines `matched` as observed live and verified locally at an equivalent state, but assigns that functional status to both `EXAM-01` and `EXAM-03`.

- `EXAM-01` has reliable unanswered VR raster geometry and extensive local workflow coverage, while its own unresolved field still requires selected/corrected, Navigator and keyboard evidence.
- `EXAM-03` has one retained unanswered QR capture and local table/calculator/scroll tests, while its own unresolved field still requires exact live table, graph, calculator and pane-scrolling states.
- `REFERENCE_INVENTORY.md` correctly describes both as `implemented/tested`, and `P0-QS-001`/`P0-QS-002` remain in progress. The stronger `matched` values are therefore false completion claims relative to the repository's status vocabulary.

Keep the current visual statuses partial. Report functional behavior as verified locally / partial against the reference until equivalent authorised interactions are observed. Do not reinterpret the passing local Questions workflows as live keyboard, calculator or selected-state parity.

### Assertion decision

No QA browser assertion was added. The reliable static facts above are already pinned more precisely in `tests/e2e/questions.spec.ts` by the retained 1600 px divider check and the retained DM/QR canvas workflows. The missing evidence concerns live behavior, not an uncovered local contract; duplicating the owner assertions in `qa.spec.ts` would not close it.

### Verification and restart point

- `./status.sh` — blocked before trusted status output by host `sandbox-exec` / `sandbox_apply` `EPERM`.
- `git status --short` — completed; the shared dirty worktree was preserved.
- Read-only PNG metadata/pixel audit — passed for both 1600 × 1000 files and reproduced the bounds/colours above.
- Static Questions implementation/test/reference review — completed; 17 owning workflows are present, but no Playwright command was executed.
- `npx eslint tests/e2e/qa.spec.ts` — passed; the QA test was not changed.
- QA-owned trailing-whitespace scan — passed.

Integrator action: keep `P0-QS-001`, `P0-QS-002` and `P0-QS-003` unresolved, and reconcile `PARITY_MATRIX.json` so `EXAM-01`/`EXAM-03` do not say functionally `matched` before equivalent live interactions exist. The next QA pass should inspect newly authorised selected/corrected DM or SJT evidence, or an existing completed mock transition, rather than re-auditing the settled unanswered VR geometry.
