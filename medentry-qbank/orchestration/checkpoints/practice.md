# Practice worker checkpoint

Updated 29 Dec 2026

## Current Practice handoff

- The retained 1440 × 1130 Subtest and Category captures establish a 54px unfinished-attempt banner, 48px default steps, 68px completed steps and 40 × 24 switches spaced 72px apart. The switch tracks begin at x312 and y358/430 on Subtest or y378/450 on Category. Corrected the banner, row heights, centred markers, type, colours and leading icon differences in the Practice-owned files. Longer notices can grow, narrow rails keep switch labels inside the column, and keyboard focus is visible.
- The selected timed card retains the measured two-layer shadow after pointer exit. A selection smaller than the first timed option no longer submits a hidden count. A category with zero eligible questions no longer offers an invented untimed unit.
- Added two synthetic cases to `tests/e2e/practice.spec.ts` for those changes, including no-refresh resizing from 1440 down to 320 and back. Both TypeScript projects, focused ESLint and the owned-file diff check passed. The integrator owns browser execution and fresh visual comparison.
- Continue with the focused Practice suite and integrated Category screenshot. Keep P0-PRA-001 open for same-state timed, untimed and Start-transition evidence. The older entries below record prior work only. The current compact setup uses the previous-step back control and hides the rail at 768px and below.

## Item continued

- `P0-PRA-001` — verify Category and timed/untimed intermediate states across measured breakpoints.
- Retained source evidence: `evaluation/reference/practice-category-live.png` at 1440 × 1130, the authorised timing-flow measurements recorded in the root inventory, and the existing local timed/untimed captures.
- The retained Category comparison is currently within its configured visual thresholds (mean absolute RGB difference 3.72; changed pixels 7.93%).
- The sequential integrator has since run the original focused Practice case and the complete cycle gate successfully: 12 server browser tests, 1 static browser test and 3 visual comparisons passed.

## Owned changes

- Added `tests/e2e/practice.spec.ts`, an isolated non-resetting test that:
  - checks the retained desktop Category card geometry at x=568, y=218, w=816, h=74;
  - resizes Category without refresh through 768 and 390 px and checks horizontal step-rail reflow, card widths and zero document overflow;
  - verifies the timed panel changes from two mobile columns / 94 px cards to four desktop columns / 102 px cards;
  - exercises an eight-question timed selection and untimed unit changes, including clamping 999 units to the two complete-unit / eight-question maximum available from the current 11-question VR fixture;
  - verifies the 390 px untimed controls stay inside the Practice surface;
  - forces one synthetic Start failure, proves the control recovers, retries successfully to an eight-question untimed attempt, and deletes that created attempt in teardown.
- Extended that test across the measured 769 → 768 boundary:
  - at 769 px it now asserts the x=288 / w=449 Practice surface, 160 px vertical setup rail and 241 px Category cards;
  - at 768 px it asserts the x=16 / w=736 surface, 736 px horizontal rail and 688 px Category cards;
  - the timed grid is asserted to change from two 102 px-high columns at 769 px to four columns at 768 px without a refresh or horizontal overflow.
- Preserved the pre-existing owned `Practice.tsx`/`practice.css` diff that gives the Category state its dedicated class and 6 px top inset; this is the correction that aligns the first card with retained reference y=218.
- No shared files, root trackers, server code, existing databases, official mocks, commits, pushes or deployments were touched.
- Attempted a fresh authorised-reference browser pass for timed/untimed screenshots. Browser surfaces were unavailable and native Chrome access was not approved, so no new live claim or implementation guess was made.

## Verification

- `npm run typecheck` — passed after the 769/768 extension.
- `npm run lint` — passed after the 769/768 extension.
- `npx playwright test tests/e2e/practice.spec.ts --list` — passed; one Practice test discovered.
- `git diff --check -- src/pages/Practice.tsx src/styles/practice.css tests/e2e/practice.spec.ts orchestration/checkpoints/practice.md` — passed.
- Integrated baseline before the new breakpoint assertions: focused Practice Chromium passed, followed by the complete `npm run test:regression` gate.
- `npx playwright test tests/e2e/practice.spec.ts` after the 769/768 extension — blocked before test execution: the managed sandbox denied the local tsx IPC socket with `EPERM`; approval mode is `never` for this worker.

## Remaining work and restart point

1. From an environment that permits the configured local servers, run `npx playwright test tests/e2e/practice.spec.ts` to verify the new 769/768 assertions.
2. If it passes, retain the functional/responsive evidence but keep `P0-PRA-001` in progress until matching authorised timed, untimed and Start-transition visual references exist at desktop and mobile sizes.
3. If it fails, restart at the first 769/768 geometry assertion and compare the actual box with the already-authorised breakpoint measurements; do not weaken the retained geometry or overflow checks without new live evidence.

## Parallel continuation

- Added conditional route guards for the three-step setup. Category now requires a valid stored subtest, and Time requires both a valid subtest and at least one category belonging to that subtest. Direct or stale deep links return to the last valid step instead of silently defaulting to VR and allowing an invalid Start.
- Validated the persisted section value rather than casting arbitrary session storage text to a section.
- Extended the owned workflow to prove `/time` redirects to `/subtest` with no setup state, then to `/category` after only a subtest has been selected. Valid completed setup still resumes normally.
- Corrected the earlier checkpoint's fixture-clamp statement per independent QA: the current 11-question VR fixture supports two complete four-question units, so `999` clamps to two units / eight questions.
- Integrator test: `npx playwright test tests/e2e/practice.spec.ts tests/e2e/qa.spec.ts`.
- `npm run typecheck`, owned-file ESLint and `git diff --check` passed. Playwright was not run from this worker.

## QA persistence correction

- Replaced the unchecked `JSON.parse(...) as string[]` category initializer with a runtime validator. Non-array legacy values and invalid JSON now recover to an empty selection; string entries are deduplicated before use.
- The existing setup guard then redirects a valid section with missing/malformed/cross-subtest categories to Category, while a missing section still redirects to Subtest.
- Extended the Practice-owned workflow with the malformed-object state in addition to the QA-owned malformed/cross-subtest assertion. Neither assertion should be weakened.
- Re-verification: typecheck, owned-file ESLint and owned-path diff check passed.
- Integrator command remains `npx playwright test tests/e2e/practice.spec.ts tests/e2e/qa.spec.ts`.

## Four-section functional continuation

- Audited the complete local setup state machine for the isolated VR, DM, QR and SJT fixtures without reading or modifying any source question bank.
- Added a Practice-owned serial workflow that covers every section card, the expected category set, an individual-category selection, All-categories selection, invalid direct-Time gating, browser Back/Forward persistence, timed/untimed conditional panels, fixture-bounded unit clamping, and successful Start routing in both modes.
- The workflow inspects each successful synthetic create request and response. It requires the selected section, categories, count and mode to reach the attempt unchanged, requires timed attempts to have the displayed remaining duration, and requires untimed attempts to have no deadline. Every created attempt is deleted, including failure cleanup.
- Found and corrected a local functional mismatch for odd-sized non-VR fixtures: DM (five questions) and SJT (three questions) were labelled as whole-minute durations even though the attempt engine grants 30 seconds per question. Practice now renders exact `mins, seconds` labels from the same duration rule, so the synthetic DM option reports 2 mins 30 seconds and SJT reports 1 min 30 seconds. This is local fixture correctness only; official non-VR choice definitions and visual parity remain unverified.
- No visual-parity status was advanced. Timed/untimed reference pairs and official non-VR timing definitions remain the evidence blockers recorded above.

Static verification for this continuation: `npm run typecheck`, focused owned-file ESLint, Playwright discovery with `--list`, and the owned-path diff check. The worker did not execute Playwright.

Integrator command: `npx playwright test tests/e2e/practice.spec.ts tests/e2e/qa.spec.ts --project=desktop-chrome`.

## Bootstrap category adapter continuation

- Replaced the runtime hard-coded category source with the shared `Bootstrap.categories` metadata now supplied by both server and static adapters. The synthetic fixture list is used only during the initial loading state; once bootstrap resolves, an empty or changed adapter list is respected rather than silently replaced.
- Persisted category validation, the Category completion marker, the Time-step summary, All-category selection and individual category cards now all use the same adapter-provided list for the active section.
- Updated the four-section workflow to derive category counts, visible category names and the submitted All-category payload from the bootstrap response rather than duplicating fixture values in the test.
- Added an isolated intercepted-bootstrap case with a synthetic VR category that is absent from the hard-coded fallback. It requires the rendered category list to change, rejects a previously valid fallback category at the Time guard after bootstrap resolves, and accepts/persists the adapter category. No source bank or real attempt is touched.
- Static verification passed: `npm run typecheck`, focused Practice ESLint, Playwright discovery (`9` tests across Practice and QA), and the owned-path diff check. Playwright was not executed by this worker.

Integrator command remains: `npx playwright test tests/e2e/practice.spec.ts tests/e2e/qa.spec.ts --project=desktop-chrome`.

## Stale bank-version continuation

- Practice now separates resumable unfinished attempts from attempts whose `bankVersion` differs from the current Bootstrap bank. Only compatible attempts expose `CONTINUE`.
- An incompatible Practice attempt displays an explicit older-bank/restart-required banner and `CLEAR & RESTART`. Confirmation deletes only stale unfinished attempts, preserves completed results and compatible unfinished work, refreshes state and returns to Subtest setup. Clear failures surface through the existing action error.
- Added a server-backed synthetic browser case using `POST /api/test/stale/:id`; it verifies the Practice banner has no Continue action, remains overflow-free after a 1440 → 390 resize, and exposes the same no-Continue/restart state in History before clearing and returning to Practice.
- Focused Practice browser execution passed: `4 passed (8.7s)` with `npx playwright test tests/e2e/practice.spec.ts --project=desktop-chrome`.
- Typecheck, focused ESLint, Playwright discovery and the owned-path diff check also passed.

The current integrator command remains `npx playwright test tests/e2e/practice.spec.ts tests/e2e/qa.spec.ts --project=desktop-chrome`.

## Responsive hardening continuation

- Audited the owned Practice surface at the existing measured 1024, 768, 600 and 390 px widths without changing the exact 1280 × 720 timed/untimed rules.
- Corrected the shared narrow-screen choice-row leak: at 560 px and below, the Practice `TIMED` / `UNTIMED` tablist now remains horizontal while its panel content reflows. The generic shared rule had stacked those two tabs vertically.
- Added explicit Category surface, rail, card-width and no-overflow checks at 1024 and 600 px, supplementing the existing 769/768/390 checks.
- Extended the dynamic timed-grid resize sequence to 390 × 844, where the grid remains two columns at x=40 / w=310 with 147 × 102 cards and no document overflow.
- Added a 390 px assertion that the timing tabs occupy the same row and remain correctly ordered, plus containment checks for the untimed input and Start control.
- Static verification passed: typecheck, focused ESLint, production build, ten-test Practice discovery, and owned-path diff check. Per worker ownership, Playwright execution remains with the sequential integrator.

Integrator command: `npx playwright test tests/e2e/practice.spec.ts --project=desktop-chrome --workers=1`.

## Direct-load conditional-state continuation

- Fixed a route-state defect on direct/reloaded Time URLs: the internal timed question count was hard-coded to four even when the persisted section was DM or SJT, whose first visible option is five questions. That left no duration card selected while Start could submit an invisible four-question configuration.
- The initial count now derives from the active persisted section's first observed timing choice. The existing section-selection and mode-selection paths continue to update it through the same timing table.
- Added synthetic coverage for VR, DM, QR and SJT direct Time loads, reload, the Category-step route plus browser Back, exactly one selected duration, and the outgoing failed-create request. DM/SJT must now send five questions; VR/QR send four.
- The same workflow verifies that Power Up with AI remains explicitly disabled/unavailable and that Retry incorrect stays checked across in-app Category/Back navigation. No AI behavior was invented and no real attempt is created because each Start request is intercepted with a synthetic failure.
- Remaining evidence gap: the connected AI service is intentionally unavailable in Phase 1, and reference persistence across a full browser reload was not observed for Retry incorrect; only verified in-app route continuity is asserted.

Integrator command: `npx playwright test tests/e2e/practice.spec.ts --project=desktop-chrome --workers=1`.

## Subtest responsive-grid continuation

- Re-audited the original vertical-stacking / unused-whitespace report against the retained 1440 px Subtest reference and the existing measured breakpoint model.
- Kept the observed fixed 256 × 158 desktop card proportions and 24 px gutters. The no-refresh workflow now requires first-row counts of 4/3/2/1 at 1920/1440/1280/1024 px, the 769→768 change from one to two cards, two cards at 640 px, and fluid one-column cards below 640 px through 390 px.
- Corrected the borderline `Decision Making` label so every retained-reference section name occupies the same two-line, 48 px-high block inside the card; this removes the one inconsistent card proportion without scaling the entire interface.
- Every viewport assertion also requires the last card to remain inside the Practice surface and document-level horizontal overflow to stay at zero.
- Remaining evidence gap: retained same-state Subtest screenshots are available at 1440 px, while exact card screenshots at the other dynamic widths are not; the multi-width behavior therefore remains regression-backed from the measured breakpoint contract rather than newly captured same-state image pairs.

Integrator command: `npx playwright test tests/e2e/practice.spec.ts --project=desktop-chrome --workers=1`.

## Transition continuity continuation

- Preserved the observed 300 ms card transitions and existing 300 ms setup / 280 ms timing-panel fades; no artificial navigation delay or single-viewport sizing was added.
- Corrected the remaining abrupt Practice-only state changes: switch tracks and thumbs, progress fills, primary/outline actions and text/back controls now use bounded 200–300 ms cubic-bezier transitions consistent with the setup cards and timing tabs.
- Added a focused browser workflow that verifies setup, mode, card, tab, switch and action timing properties, then emulates `prefers-reduced-motion: reduce` and requires animations and Practice-owned transitions to resolve to none/zero duration.
- This is interaction polish and accessibility hardening only. It does not advance visual parity for the still-unretained official Start transition.

Static worker verification: `npm run typecheck`, focused owned-file ESLint, Playwright discovery and the owned-path diff check. The sequential integrator still owns browser execution.
