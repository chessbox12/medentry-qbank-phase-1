# Mocks and History worker checkpoint

Updated: 29 Dec 2026

## Catalogue follow-up

- Applied the signed-in 1280 × 720 reference measurements to both catalogues. Replaced overlapping launch and chart layers with a responsive grid. Filter spacing, title, metric controls and empty states use the observed values.
- Subtest Mocks now has working metric buttons and a launch action for the selected isolated rehearsal. Both catalogues chart valid submitted raw scores in time order. Scaled scores and percentiles require an official provider and remain unavailable.
- Full Mocks renders the four official VUE links and the local Enter Results component below every filter. No official attempt was started.
- Focused ESLint, TypeScript and diff checks passed. Playwright discovered 21 workflows in `tests/e2e/mocks.spec.ts`. The integrator still needs to run Chrome and confirm the measured geometry, dynamic resize and chart interactions. Official mock questions, score services and transitions remain unverified.

## Earlier work on 27 Dec 2026

## Owned changes present

- `src/pages/Mocks.tsx` distinguishes official unavailable catalogue rows from the isolated rehearsal, adds truthful unavailable/empty states and exposes selected filter/metric semantics.
- `src/pages/History.tsx` adds selected-state semantics and clears stale action errors when activity/view tabs change.
- `src/styles/mocks.css` styles rehearsal boundaries, unavailable VUE state and narrow-width rows.
- `tests/e2e/mocks.spec.ts` adds two fixture-only workflows for catalogue geometry, disabled official actions, rehearsal continuation/retry, immutable submitted attempts, History filters/reopen and responsive overflow.
- No official mock was launched or consumed, and no existing question database was opened.

## Verification before timeout

- `npm run typecheck` — passed.
- Focused ESLint for Mocks, History and the mocks spec — passed.
- `npm run build` — passed.
- Playwright discovery — 2 tests found.
- Owned-path `git diff --check` — passed.
- Browser execution did not complete; the worker timed out with an empty structured report.

## Restart point

Run `npx playwright test tests/e2e/mocks.spec.ts` in the integrator's browser-capable environment. Keep `P1-MOCK-001` and official full-mock instructions/transitions unresolved until both focused workflows pass and authorised completed-attempt evidence is inspected.

## Follow-up correction

- Fixed completed Subtest Mock `RETRY` from History so it starts/reuses the same mock definition instead of silently converting the workflow into an untimed Practice retry.
- Extended the immutable/history workflow to assert the new attempt keeps `activityType: subtest`, retains `definitionId: phase1-vr-mock`, and leaves the submitted attempt unchanged.
- Practice History still uses the incorrect-question retry endpoint; Full Mocks remain non-retryable from History, matching the existing explicit boundaries.

Integrator test: run `npx playwright test tests/e2e/mocks.spec.ts`; the two serial workflows must both pass.

## Dialog-focus follow-up

- Reviewed the root-integrated Mock instructions focus behavior against the independent QA assertion.
- The single `GOT IT` control receives focus after open; Tab is contained on that control; Escape closes while focus is still inside the dialog; both Escape and the close action restore `How to use mocks` on the next animation frame.
- Mirrored those assertions in the Mocks-owned catalogue workflow so the QA and owner suites enforce the same contract.
- Completed Subtest Mock retry identity remains covered from both the catalogue and History: the submitted result is immutable and retries retain `activityType: subtest` plus `definitionId: phase1-vr-mock`.
- Re-verification: typecheck, owned-file ESLint and owned-path diff check passed; Playwright remains integrator-owned.

Integrator command: `npx playwright test tests/e2e/mocks.spec.ts tests/e2e/qa.spec.ts`.

## History functional continuation

- Added a third synthetic-only History workflow covering Practice Attempts and Questions, activity/view selected states, section/status/date filters, filter `CLEAR`, unfinished-attempt cancel/clear, result review, question review, incorrect-question retry, continue routing and submitted-attempt immutability.
- The workflow resizes the same rendered Attempts and Questions states without refresh through 1440 × 900, 1024 × 768, 768 × 700 and 390 × 844. It asserts the existing two-column/one-column transition and zero document overflow, but does not advance visual-parity status.
- Found and corrected a local section-filter defect for Full Mock history. A Full Mock contains all four sections but has no single `attempt.section`; the old attempt-level predicate therefore removed it whenever a subtest was selected, making section-filtered Full Mock question history impossible. Full attempts now remain eligible, while the Questions aggregation applies the selected section to each question.
- Extended the completed-rehearsal workflow to require a Full Mock to remain visible under the QR filter, expose exactly the four synthetic QR questions in Questions view, and restore all 20 rehearsal questions after `CLEAR`.
- All attempts are isolated test records created through the local test API. No official reference mock, source question bank, deployment or shared tracker was touched.
- Static verification passed: typecheck, focused Mocks/History ESLint, Playwright discovery (`9` tests across Mocks and QA), and the owned-path diff check. Playwright was not executed by this worker.

Integrator command: `npx playwright test tests/e2e/mocks.spec.ts tests/e2e/qa.spec.ts --project=desktop-chrome`.

## Stale bank-version continuation

- Mocks now distinguish active attempts by bank version. `CONTINUE` and the Continue filter include only compatible active attempts. Incompatible attempts show `Question bank updated · restart required` and a `RESTART` action that safely deletes the outdated local attempt before starting the same isolated definition with the current bank.
- Catalogue rows now resolve active and submitted attempts independently. A stale active rehearsal no longer hides the latest completed score/`REVIEW`; after the stale attempt is cleared, the completed result remains `RETRY`-eligible.
- History applies the same rule: incompatible unfinished attempts never expose `CONTINUE`, show a restart-required state and provide `CLEAR & RESTART`. Practice returns to setup after deletion; rehearsal mocks delete and recreate the same definition. Submitted rows remain on the existing immutable `REVIEW`/`RETRY` paths regardless of version mismatch.
- Added a test-endpoint-backed stale rehearsal case with no-refresh 1440 → 390 resizing. It verifies the Continue filter excludes the stale attempt, the catalogue restart creates a different current-bank attempt, and a completed historical result remains reviewable/retryable even when the Bootstrap bank advances.
- Browser results: all four Mocks/History workflows passed in the requested combined run. That run later hit a Playwright trace-artifact `ENOENT` while closing an unrelated sidebar QA test; no application assertion failed. Rerunning `tests/e2e/qa.spec.ts` alone passed all `6` tests in `6.0s`. The focused Practice stale suite also passed all `4` tests in `8.7s`.
- Typecheck, focused ESLint, 14-test Playwright discovery and the owned-path diff check passed.

Integrator command remains: `npx playwright test tests/e2e/mocks.spec.ts tests/e2e/qa.spec.ts --project=desktop-chrome`.

## Truthful performance-state follow-up

- Removed the fabricated `2,500 … 0` Full Mock chart axis from the Mocks-owned visual layer. Isolated fixtures contain no cohort percentile, scaled-score or time-series service, so numeric graph values are no longer implied.
- Metric and section controls remain operable because those controls are observed shell elements, but their visible empty-chart copy now updates with the selected scope and metric and explicitly states that the corresponding data is unavailable in the isolated Phase 1 build.
- Preserved the measured chart footprint and existing responsive margins. Added browser assertions for the initial and changed visible unavailable state and for the absence of the legacy pseudo-element axis.
- TypeScript, focused ESLint, production build, 14-test Playwright discovery and owned-path diff check pass. Browser execution remains integrator-owned.

Integrator command: `npx playwright test tests/e2e/mocks.spec.ts --workers=1`.

## Official-attempt safety and fractional-score correction

- Hardened the Phase 1 catalogue boundary at the data and action layers. Only definitions that are both `available` and explicitly `rehearsal: true` can enter the launchable fixture list, start, restart, resume or expose completed actions. A stale Bootstrap record cannot turn an official shell into an enabled control or attach a legacy active attempt to it.
- Added a synthetic hostile-client regression that injects an `available: true` non-rehearsal definition and an active attempt matching an official catalogue id. The official Subtest and Full rows must remain visible as disabled `UNAVAILABLE` shells, stay out of keyboard focus, ignore direct DOM clicks, issue zero create requests, and keep the isolated rehearsal visibly labelled and operable. Official VUE actions remain disabled.
- Corrected valid fractional DM scoring in Mocks and History. `earned` may now be any finite value in `[0, possible]`, while `possible` must remain a positive integer; negative, non-finite, zero-denominator and over-maximum values still fail closed. A focused History regression requires `0.2/5` to remain visible and Retry-eligible while impossible scores stay unavailable.
- No official reference attempt or external service was opened. TypeScript, focused ESLint and diff checks pass; Playwright remains integrator-owned.

Integrator command: `npx playwright test tests/e2e/mocks.spec.ts --workers=1`.

## History Questions/filter continuation

- Kept the observed Questions contract intact: each result is a whole-row Review link, the right rail exposes only `All`, `Reviewed` and `Not Reviewed`, `To` stays disabled until `From` is populated, and `CLEAR` resets subtest/review/date state.
- Aligned Questions metadata with the same live date convention used by Attempts (`27 Dec, 2026`) rather than the locale-dependent no-comma variant.
- Hardened narrow containment by giving the History main/title/list/row/copy/action/filter layers explicit shrink boundaries and wrapping long synthetic or future approved labels instead of allowing them to widen the page.
- Extended the owned workflow to exercise the Questions-specific unmatched-date empty state and `CLEAR` restoration, assert the observed 600-weight 16/24 title treatment, and resize the same loaded Questions state through 1440/1024/900/768/600/390 without refresh while checking the main row and filter rail stay inside the viewport.
- Same-content visual comparison and every possible filter combination remain unverified because no proprietary reference rows are retained. No reference attempt, source bank or external service was touched.
- TypeScript, focused ESLint and owned-path diff checks pass; Playwright remains integrator-owned.

Integrator command: `npx playwright test tests/e2e/mocks.spec.ts --workers=1`.

## History Attempts visual-parity continuation

- Rechecked the retained local 1280px History render against the authorised desktop reference and the latest read-only live inspection. The card and filter geometry already follows the measured structure: a 665px main card column at 1280px, 114px rows, 64px section bubbles, a separated right filter rail and the 1024/900 responsive transition.
- Corrected the remaining observable timestamp mismatch. Completed rows now render the live `27 Dec, 2026, 21:07` convention with a comma after the month and a zero-padded 24-hour clock instead of the browser-dependent `27 Dec 2026, 9:07 pm` locale string.
- Matched the live Attempts/Questions control more closely: dark selected text inside a white coral outline, a pale-grey inactive surface, seven-pixel rounding and the measured compact label treatment. The selected and inactive states transition smoothly without changing the measured 120/130px geometry.
- Strengthened the owned browser workflow with assertions for the 665 x 114px card footprint, 64px icon bubble, exact selected/inactive computed styles and official timestamp pattern.
- `npm run typecheck`, focused TypeScript/Playwright ESLint and owned-path `git diff --check` pass. Per repository ownership rules, Playwright execution remains with the integrator.

Integrator command: `npx playwright test tests/e2e/mocks.spec.ts --workers=1`.
