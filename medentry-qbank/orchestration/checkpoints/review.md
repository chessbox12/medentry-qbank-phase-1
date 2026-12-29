# Results and Review worker checkpoint

Updated: 27 Dec 2026 — parallel continuation

## Item and status

- Continued `P0-REV-001` from the retained equal-viewport Results and Review evidence.
- Status: **partial**. Implementation and static checks are complete, but this worker sandbox could not bind the local preview server or launch Chromium, so the new role-owned browser tests have not executed.
- No existing question database, official mock, deployment, root tracker or non-owned implementation path was touched.

## Evidence inspected

- `evaluation/reference/attempt-details-live.png` — authorised completed Practice result at 1440 × 900.
- `evaluation/local/practice-results.png` — current isolated fixture result at 1440 × 900.
- `evaluation/reference/answer-review-live.png` — authorised completed Practice review at 1440 × 900.
- `evaluation/local/answer-review.png` — current isolated fixture review at 1440 × 900.
- `evaluation/workstreams/reference-question-ui.md` and `evaluation/parity.md` for measured geometry and documented evidence limits.
- Fresh Chrome inspection was attempted but computer-use access was not approved. No live state was changed.

## Changes

- `src/pages/Results.tsx`
  - Kept the explicit Phase 1 timing-unavailable message and associated it with the categorical outcome chart.
  - Removed the extra in-flow chart heading so the plot begins at the retained reference boundary.
- `src/pages/Review.tsx`
  - Matched the observed Practice title/breadcrumb form: `MedEntry QBank (<attempt>) - <count> Questions`.
  - Clamped invalid direct question URLs to the last available review question instead of leaving a permanent loading state.
  - Added truthful filter/listbox and answer-visibility state semantics.
  - Made note saving await the API response; failed saves remain open and question changes remount the correct note editor.
  - Calculated divider drag ratios from the review content surface rather than the full viewport.
  - Normalised empty-response explanation feedback and marked the active page in question navigation.
- `src/styles/review.css`
  - Made fixture outcome marks equal-height categorical marks so they do not imply unavailable timing magnitudes.
  - Matched the reference Results vertical rhythm after removing the in-flow chart heading.
  - Anchored Review Prev/Next controls to the surface edges while the numbered strip remains scrollable.
- `tests/e2e/review.spec.ts`
  - Added two isolated fixture workflows covering 1440 × 900 Results geometry and unavailable analytics; Review shell/split/footer geometry; invalid-route recovery; filters; answer visibility; correct/incorrect/unanswered explanations; notes; bookmarks; Prev/Next navigation; and content-relative divider dragging.

## Verification

- `npm run typecheck` — passed twice.
- `npx eslint src/pages/Results.tsx src/pages/Review.tsx tests/e2e/review.spec.ts` — passed twice.
- `npx playwright test tests/e2e/review.spec.ts --list` — passed; 2 tests discovered.
- `git diff --check -- <owned implementation/test paths>` — passed.
- `npx playwright test tests/e2e/review.spec.ts` — blocked before test execution: `tsx watch` could not create its IPC pipe (`EPERM`). Retrying with `TMPDIR=/private/tmp` had the same result.
- Standalone Playwright Chromium smoke launch — blocked by the worker sandbox; Chrome exited with `SIGABRT`.
- Complete regression gate was not run; it remains integrator-owned.

## Remaining work and precise restart point

1. In the integrator or another browser-enabled sandbox, run `npx playwright test tests/e2e/review.spec.ts` first. Expected result: 2 passed.
2. If a geometry assertion differs, inspect only `src/styles/review.css`; the intended desktop values are Results chart y=268 and Review main x=80/y=88/w=1328/h=780 with 108/40/54 px heading/question/footer rows.
3. Regenerate current matching-state Results/Review screenshots through the integrator-owned evidence workflow and compare them with the retained 1440 × 900 references before changing `P0-REV-001` status.
4. Keep proprietary per-question timing, cohort analytics and scaled marks unavailable. Fresh live evidence is still required for the exact UCAT View transition and selected/corrected review-state styling.

## Parallel continuation

- Rechecked the current 1440 × 900 local Answer Review against the retained unanswered reference. The reference help prompt and `ASK MAI` action remain single-line; the local prompt and action wrapped despite equivalent pane geometry.
- Added review-owned sizing rules so the desktop help prompt uses the observed compact 13/18 typography and the action cannot shrink or wrap. At responsive widths the prompt is allowed to wrap again, preserving containment.
- Added a matching-state assertion for the prompt line height, 38 px action height and non-wrapping action. The integrator should run `npx playwright test tests/e2e/review.spec.ts` and regenerate the 1440 × 900 Answer Review image.
- `npm run typecheck`, owned-file ESLint and `git diff --check` passed. Playwright was not run from this worker.

## Mai-card containment continuation

- QA identified horizontal overlap/overflow risk at 1024, 900 and 769 px because the retained 1440 single-line prompt rule remained active while the answer pane stayed at 39% width.
- The card and prompt group now have explicit shrinkable flex bounds. The prompt remains one 18 px line at 1440 px, then wraps below 1100 px while `ASK MAI` remains a fixed, non-wrapping 38 px action to its right.
- The review-owned workflow now checks prompt/button/card bounds and answer-pane scroll overflow at 1440, 1024, 900, 769, 768 and 390 px without refreshing, then restores 1440 before continuing the interaction suite.

Integrator command: `npx playwright test tests/e2e/review.spec.ts tests/e2e/qa.spec.ts --project=desktop-chrome`. Both Review workflows and the QA help-card containment assertion must pass.

## Retained-content fidelity continuation

- Re-read the authorised `evaluation/reference/answer-review-live.png` at its native 1440 × 900 size and the retained measurements in `evaluation/workstreams/reference-question-ui.md`. The reference passage uses approximately 16 px type on a 20 px line; the local inherited rule was 15 px on a 21.75 px line.
- A direct pixel inspection of the same retained capture places the visible splitter affordance at x=879..894 and y=444..467: a 16 × 24 px white handle with a dark rounded border and two short vertical marks. The local control exposed only an unbordered text glyph.
- `src/styles/review.css` now applies the evidenced 16/20 passage typography and renders a 16 × 24 px bordered handle around the existing `Ⅱ` marker. `src/pages/Review.tsx` adds only the presentational handle child; the button keeps its existing accessible label and drag behavior.
- No width, grid-row, overflow, breakpoint or drag-ratio rule changed, so the existing 1440/1024/900/769/768/390 containment behavior is preserved. The handle continues to disappear with its divider at the existing 768 px breakpoint.
- `tests/e2e/review.spec.ts` now checks the computed passage typography and handle dimensions/border in the retained 1440 × 900 workflow before exercising the unchanged resize matrix and interactions.

Verification from this worker:

- `npm run typecheck` — passed.
- `npx eslint src/pages/Review.tsx tests/e2e/review.spec.ts` — passed; the CSS path is outside this repository's ESLint configuration and was reported as ignored when included.
- `git diff --check -- src/pages/Review.tsx src/styles/review.css tests/e2e/review.spec.ts orchestration/checkpoints/review.md` — passed.
- Playwright was not run from this worker, per role constraints.

Integrator handoff: run `npx playwright test tests/e2e/review.spec.ts --project=desktop-chrome`. Require both Review workflows to pass, including the existing no-refresh viewport loop at 1440, 1024, 900, 769, 768 and 390 px. Then regenerate the 1440 × 900 unanswered Review screenshot and confirm the handle shape and passage rhythm against `evaluation/reference/answer-review-live.png`; do not infer answer-state styling from a mismatched fixture.

## Live semantic-parity continuation

- A fresh authorised read-only inspection confirmed that Results exposes `History` and `REVIEW QUESTIONS` as links, while the local page rendered both destinations as non-link text/imperative button behavior. `src/pages/Results.tsx` now uses real router links with the observed destinations, preserving browser-history, keyboard and link semantics.
- The same inspection exposed UCAT View as a switch. The existing Review checkbox now carries the semantic `switch` role and an explicit accessible name while preserving the current visual toggle and state behavior.
- `tests/e2e/review.spec.ts` now asserts both Results link targets and the Review switch's initial checked state.
- `npm run typecheck`, owned-file ESLint and `git diff --check` passed. Playwright remains integrator-owned and was not run by this worker.

## Attempt Details geometry and containment continuation

- Recompared `evaluation/reference/attempt-details-live.png` and `evaluation/local/practice-results.png` at their native 1440 × 900 viewport, then applied the fresh live ~1106 × 720 structural evidence.
- The local `Attempt Details` heading inherited an oversized generic page heading. The observed narrow summary column uses a compact 16/24 heading, so `src/styles/review.css` now fixes that typography without moving the retained chart or segment geometry.
- The local Subtest row reused the date calendar icon; `src/pages/Results.tsx` now renders the observed open-book glyph for that row while retaining the date and grade calendar icons.
- `tests/e2e/review.spec.ts` now asserts the summary heading typography and Subtest glyph, then dynamically resizes the same Results page through 1106, 1024, 960, 959, 768, 600 and 390 px. It checks chart/segment/card containment, document overflow, and the existing side-by-side-to-stacked boundary without refreshing.
- `npm run typecheck`, owned-file ESLint and `git diff --check` passed. The exact 959/960 stack boundary is locally verified behavior rather than a live-parity claim; authorised evidence confirms side-by-side geometry at ~1106 and retained 1440 only. Playwright remains integrator-owned and was not run by this worker.

## Mai card and Filters continuation

- Recompared the retained 1440 × 900 Review pair. The reference help card uses a circular pink Mai illustration; the local card still showed a literal `M`. To avoid copying a personal/proprietary portrait while retaining the evidenced treatment, `src/pages/Review.tsx` now renders a circular, aria-hidden generic assistant sparkle mark and `src/styles/review.css` fixes its 19 px icon geometry inside the existing 38 px disc.
- The reference Filters control has no leading filter glyph: only `Filters (0)` and a trailing chevron. The implementation already had that structure, so no speculative icon was added or removed. The focused test now locks it to exactly one SVG with the `lucide-chevron-down` class.
- `tests/e2e/review.spec.ts` also asserts the assistant mark is one empty-text SVG inside a 38 × 38 px circle with 50% radius, preserving accessibility and the existing disconnected ASK MAI dialog.
- `npm run typecheck`, owned-file ESLint and `git diff --check` passed. The actual reference Mai character illustration remains intentionally unmatched; the local generic mark reproduces the observed circular treatment without retaining proprietary/personal imagery. Playwright remains integrator-owned and was not run by this worker.

## Correct-answer badge placement continuation

- REVIEW-002 was checked against the retained authorised unanswered Review: the green `Correct Answer` badge sits directly beneath the correct option copy and before the separate poll/percentage column.
- The existing single-choice/TFCT structure was already directionally correct. `src/pages/Review.tsx` now gives the badge an explicit `correct-answer-badge` hook, while `src/styles/review.css` locks it to the option-copy column with a start alignment and bounded width rather than relying only on the parent's generic flex rules.
- `tests/e2e/review.spec.ts` adds a dedicated synthetic single-choice/TFCT workflow. At 1440 × 900 and 390 × 800 it asserts the badge is below the full option-text box, left-aligned with that text, contained by the copy column, left of the poll column, and free of answer/document overflow.
- `npm run typecheck`, owned-file ESLint and `git diff --check` passed. Playwright remains integrator-owned and was not run by this worker.
- Renderer uncertainty: this evidence applies to option-row renderers (`single`, `tfct`, and table-backed multiple choice). The five-statement DM renderer has per-statement Yes/No badges and a different observed layout, so its badge geometry is not promoted by this assertion.

## Compact Review branding continuation

- REVIEW-004 was compared with the retained authorised 1440 × 900 Review header. The observed top-left mark is graphic-only: a 24 px circular session/timer mark with a 5 px red status dot and an adjacent 16 px circular chevron. It contains no text or account identity.
- `src/pages/Review.tsx` now exposes the existing local clock/chevron composition as one generic `Review session status` image, marks its internal primitives presentational, and adds a dedicated chevron hook. No proprietary logo/avatar asset or identity detail was copied.
- `src/styles/review.css` explicitly preserves the 16 × 16 px circular chevron sizing while reusing the existing local Lucide primitives and 24 px clock treatment.
- `tests/e2e/review.spec.ts` asserts the mark has no text, the 24/5/16 px geometry and red dot, the desktop rail remains exactly 48 px through 768 px, and the rail is removed at the observed 600/390 mobile states.
- `npm run typecheck`, owned-file ESLint and `git diff --check` passed. Playwright remains integrator-owned and was not run by this worker. The exact proprietary glyph stroke shape remains approximate because the implementation deliberately reuses local SVG primitives; geometry and structural treatment are evidenced.

## Results truthfulness and bookmark ordering continuation

- `src/pages/Results.tsx` now fails closed unless a score has a finite in-range earned value, a positive integer denominator, non-negative integer outcome counts that total the denominator, an earned value compatible with correct/partial counts, and internally valid section aggregates. Invalid payloads show `Unavailable`, expose no retry action, render no score percentage bar, and keep unit performance unavailable.
- `src/pages/Review.tsx` now keeps per-question bookmark desired state separate from the last server-confirmed state. Each click updates the pressed state immediately, queued responses are reconciled without overwriting newer intent, and a newest failed write rolls back to the last confirmed value.
- `tests/e2e/review.spec.ts` adds hostile Results payload coverage for over-maximum, zero-denominator, negative, fractional-denominator, non-finite-equivalent and impossible outcome-count cases. It also delays the first bookmark PATCH, activates the control twice rapidly, verifies the ordered `true`/`false` writes, checks persistence, and reloads to prove the final state is durable.
- `npm run typecheck`, owned-file ESLint and `git diff --check` passed. Playwright was not run from this worker, per role constraints.

Integrator handoff: run `npx playwright test tests/e2e/review.spec.ts --project=desktop-chrome`. The new bookmark workflow must retain `aria-pressed=false` while the first PATCH is blocked and after reload; every hostile-score iteration must show unavailable grade/performance/unit data and no retry action.

## Review resume, navigation and Results grouping — 29 Dec 2026

- The completed Review follow-up in `evaluation/workstreams/autonomous-reference.md` records reopening at the last question. Results now links to the latest valid number saved for that attempt in the same browser. Explicit question URLs take precedence. Only the position is saved. Invalid or inaccessible storage falls back to question one.
- Navigating Back to a question outside the active filter clears the stale filter. The existing stable Not yet reviewed snapshot remains intact when navigating within it. The numeric rail scrolls to the active question on navigation and resize. Each question starts at the top of the desktop panes or mobile reading area.
- The expand control recorded in `evaluation/workstreams/reference-question-ui.md` now enters and exits browser fullscreen. An embedded browser that denies fullscreen can expand Review inside its own viewport. The precise live expansion transition still needs paired verification.
- Results uses explicit passage identifiers to keep distinct passages separate even when their categories overlap. It lists ungrouped questions separately. A wide outcome chart scrolls horizontally and supports Home and End without adding unsupported timing data.
- TypeScript, focused ESLint and the owned diff check passed. The integrator owns browser execution of the 19 Review and Results workflows, including the new resume, fullscreen and 44-question cases. Exact same-state live parity and cross-device resume remain unverified.
