# Independent QBank QA audit

Audit date: 25 December 2026  
Audited baseline: `2dcdb77` plus the active-question worktree changes present during the audit  
Scope: read-only inspection of Practice, question solving, Results/Review, Subtest/Full Mocks, History, the public static build, and existing automated tests. Existing question databases were not opened, imported, transformed, or modified.

## Outcome

The existing happy-path tests pass, and a read-only route sweep found no console/page errors or document-level horizontal overflow on the six principal routes at 1920, 1024, 768, and 560 px widths. The application is nevertheless not complete. Two data-integrity/architecture defects and several observable interaction defects remain outside current test coverage. Two additional defects found during this audit were corrected in the shared worktree and are explicitly marked below pending the orchestrator's authoritative regression run.

Priority meanings:

- **P0**: can corrupt a result or makes the Phase 2 bank architecture unsafe.
- **P1**: core QBank workflow is materially wrong or inaccessible.
- **P2**: important parity, resilience, or verification gap.
- **P3**: peripheral shell/accessibility gap.

## Ranked findings

Findings are open unless their heading says **corrected in current worktree**.

### P0-1 — Submission can finalize before the last answer is saved

Affected modules: `src/pages/Exam.tsx:45-52,75-83`; `server/index.ts:190-223,226-252`

Evidence:

- Answer writes are serialized through `saveQueue.current`.
- `completeSection()` calls `api.submit()` or `api.endSection()` immediately and never awaits that queue.
- The server only applies response changes while the attempt is `active`. If finalization or a full-mock section lock wins the race, the later PATCH returns successfully but does not add the response.
- Existing E2E tests contain no delayed/intercepted PATCH case (`rg` finds no `saveQueue`, network delay, or route interception coverage).

Reproduction:

1. Delay `PATCH /api/attempts/:id` after selecting the final answer.
2. Immediately open Navigator, choose End Review, and submit (or end the full-mock section).
3. Allow the delayed PATCH to complete.
4. Open Results/Review: the last answer is absent and the immutable score was calculated without it.

Required correction/acceptance:

- Drain the answer queue and persist current navigation/elapsed state before any manual submit, section end, timer-expiry finalization, or transition.
- Add a server E2E regression that intentionally delays the final response PATCH and proves the submitted result contains it.

### P0-2 — The public static bundle contains the answer key and explanations

Affected modules: `src/api.ts:16-30`; `src/demoApi.ts:1,61+`; `server/fixtures.ts`; GitHub Pages build configuration

Evidence:

- The public Pages build selects `demoApi`, which imports `questionById`, `responseScore`, and the fixture module into the browser.
- After the static production build, `rg -l "The final sentence states that a local foundation covers half|Returning seeds is encouraged" dist/assets/*.js` returns the generated JavaScript asset.
- This contradicts the parity claim that the answer key only appears after server finalization. UI hiding is not an access boundary when the answers ship to every browser.

Reproduction:

1. Build with `GITHUB_PAGES=true VITE_STATIC_DEMO=true`.
2. Search the emitted JavaScript for a known explanation or correct-answer fixture string.
3. Observe the answer data without starting or submitting an attempt.

Required correction/acceptance:

- Do not use a client-scored static bundle for a future real question bank. Host the public preview behind the server API, or keep only explicitly disposable demo data in the static artifact.
- Add a production-artifact check that fails if protected answer/explanation fields are emitted into client chunks.

### P1-1 — Answer Review clips controls and content in small windows — **corrected in current worktree**

Affected modules: `src/pages/Review.tsx`; `src/styles.css:390-465,512-558`

Evidence from a resize-without-refresh Playwright pass on a submitted review:

- At 560 px, `.review-main` is `x=40, width=520`, while `.review-heading`, `.review-questionbar`, `.review-content`, and `.review-pagination` resolve to `width=548.84` and end at `x=588.84`.
- At 390 px, `.review-main` is `x=40, width=350`, but those children resolve to `width=445.64` and end at `x=485.64`.
- `body.scrollWidth` remains equal to the viewport because `.review-main` uses `overflow:hidden`; the extra 95.64 px is clipped and unreachable rather than scrollable.
- At 640 px, `.review-controls` grows to 132 px high inside the fixed 108 px heading row and overlaps the following question bar.

Reproduction:

1. Open `/review/:submittedAttempt/1` at desktop width.
2. Resize dynamically to 640, 560, then 390 px without refreshing.
3. Inspect the right side of the heading, question toolbar, answer content, and numbered pagination.

Correction present / remaining acceptance:

- The shared worktree now adds `min-width: 0`, automatic responsive grid rows, a column layout for the heading, and horizontally scrollable non-wrapping review controls.
- The orchestrator still needs to run the matched 768/640/560/390 resize tests and assert every review region's bounding box remains within the viewport and wrapped controls do not overlap the question bar.

### P1-2 — Practice setup switches are decorative and have no effect

Affected modules: `src/pages/Practice.tsx:55-60,98-99`; practice-start API adapter

Evidence:

- `Power Up with AI` and `Retry incorrect` are uncontrolled checkboxes with no state or handler.
- `start()` sends only activity type, section, count, and mode. It never sends `retryQuestionIds` or any AI configuration, although the API supports retry IDs.

Reproduction:

1. Enable either switch on Practice setup.
2. Complete the remaining setup and start.
3. The same fixture sequence and behavior are produced; reloading also loses the visual switch state.

Required correction/acceptance:

- Implement the observed MedEntry behavior and dependencies, or render an honest disabled/unavailable state until the service exists.
- For Retry Incorrect, derive eligible submitted-question IDs and prove only those questions start. Do not leave an enabled-looking inert control.

### P1-3 — “Launch Next Mock” creates duplicate active full mocks — **corrected in current worktree**

Affected modules: `src/pages/Mocks.tsx:61-72,82`; start API behavior

Evidence from an isolated static-demo browser context:

- First click created active attempt `566be189-...` for `phase1-full-rehearsal`.
- Returning directly to Full Mocks and clicking the same banner again created `445636d8-...`; both remained active for the same definition.
- The banner always executes `start(fixtureDefinitions[0])` and does not consult `prior()`.

Reproduction:

1. Click `LAUNCH NEXT MOCK (P1FD)`.
2. Navigate back/directly to Full Mocks without finishing.
3. Click the launch banner again.
4. History/storage now contains two active attempts for the same full-mock definition.

Correction present / remaining acceptance:

- The shared worktree now makes the launch banner continue an existing incomplete attempt before starting a new one.
- The orchestrator still needs to run the new regression. Server-side idempotency remains recommended so direct concurrent start requests cannot create duplicates.

### P1-4 — Untimed “Time Taken” can under-report the session

Affected modules: `src/pages/Exam.tsx:45-52,54-73`; `src/pages/Results.tsx:73-89`

Evidence:

- Untimed elapsed time is saved only by a ten-second interval.
- Manual completion does not persist the current `elapsed` value first.
- Results prefers any non-zero saved elapsed value over the created/submitted wall-clock fallback. An attempt submitted at 19 seconds after the 10-second write displays 10 seconds.

Reproduction:

1. Start untimed Practice and wait until shortly after the first 10-second save.
2. Submit before the 20-second save.
3. Results reports the last checkpoint rather than the actual elapsed time.

Required correction/acceptance:

- Save current elapsed time in the same ordered completion transaction/sequence.
- Add a deterministic test for submission between persistence ticks.

### P2-1 — Review contains enabled-looking decorative controls

Affected modules: `src/pages/Review.tsx:57-60`; `src/components/Shell.tsx:17-20,27-31`

Evidence:

- Review's compact rail has one real Home button followed by ten bare SVG icons; they are not focusable or actionable.
- The Review question bar renders a bare `Maximize2` icon with no button or fullscreen handler.
- The shell has nine `button.nav-static` elements with no handler, plus bare help/bookmark/notification icons.
- The read-only DOM audit counted ten bare Review rail icons and one bare fullscreen icon at every tested viewport.

Required correction/acceptance:

- Implement the observed destinations/actions, or use a truthful disabled presentation that does not imply interactivity.
- Exercise every QBank-adjacent control in an interaction inventory test.

### P2-2 — Required question keyboard shortcuts are absent

Affected modules: `src/pages/Exam.tsx`; `src/components/CalculatorPanel.tsx`

Evidence:

- Repository search finds no question-level `keydown` listener or `onKeyDown` shortcut handling.
- The directive requires live-reference verification of answer, navigation, flagging, and calculator shortcuts; no test mentions them.

Required correction/acceptance:

- First record the actual MedEntry bindings; then implement only the observed bindings and add focus-aware tests (shortcuts must not corrupt text/select input behavior).

### P2-3 — Partially correct multi-statement answers are classified inconsistently

Affected modules: `src/pages/Review.tsx:9,31-43,87-92`; `src/pages/History.tsx:52-59`; `src/pages/Results.tsx`

Evidence:

- History and Results represent partial credit.
- Review's filter model has only Correct/Incorrect/Unanswered, and `reviewState()` maps any not-fully-correct statement object to Incorrect.
- A DM answer with some correct statements is therefore “Partial” in History/Results but “Incorrect” in Review filtering.

Required correction/acceptance:

- Match the live Review taxonomy. If MedEntry exposes Partially Correct, add it; otherwise document and consistently map the state across all three screens.

### P2-4 — API failures can become unhandled rejections with no usable recovery

Affected modules: `src/pages/History.tsx:25-37`; `src/pages/Results.tsx:32-37`; `src/pages/Mocks.tsx:63-67`; `src/pages/Review.tsx:25,45-48`

Evidence:

- History question aggregation has `Promise.all(...).then(...).finally(...)` without `catch`.
- History remove/retry, Results retry, Mock start, Review load, and Review metadata saves lack visible error handling.
- A transient 4xx/5xx can therefore produce an unhandled rejection and leave stale/busy UI without an actionable message.

Required correction/acceptance:

- Add consistent error state and retry behavior.
- Add request-failure E2E cases and assert no `pageerror`/unhandled rejection.

### P2-5 — Current visual evidence is not a final matched-state baseline

Affected modules/artifacts: `evaluation/parity.md:66-77`; `evaluation/reference/*`; `evaluation/local/*`; `evaluation/diffs/*`

Evidence:

- The parity document explicitly says the diff metrics predate later corrections.
- The retained Answer Review metric is mean RGB difference 18.81 with 29.50% of pixels above the threshold.
- Several local screenshots are 1280 px wide while the reference evidence is 1440 px; those pairs cannot prove 1:1 parity.

Required correction/acceptance:

- Recapture reference/local pairs at identical viewport, zoom, route, question, and interaction state after the current changes.
- Treat any unmatched state as partial/unverified, not complete, until the new comparison is recorded.

### P3-1 — Modal/navigator accessibility semantics are incomplete

Affected modules: `src/pages/Exam.tsx:129-130,162-165`; `src/pages/History.tsx:48`

Evidence:

- Navigator and several confirmation modal backdrops do not use dialog semantics or focus management.
- Navigator's close icon button has no accessible name.

Required correction/acceptance:

- Add `role="dialog"`, `aria-modal`, an accessible title/name, initial focus, Escape handling, focus containment, and focus restoration.

## Verification evidence

- `npm test`: **2 passed, 0 failed**.
- `npm run test:e2e:static`: **1 passed, 0 failed**, including build, answer persistence across reload, submit, History, and Review reopen.
- Read-only Playwright route sweep: Practice, Subtest Mocks, Full Mocks, History, Results, and Review at 1920×1080, 1024×768, 768×700, and 560×700; **no console errors or page errors**.
- Document-level width checks were clean at those sizes, but the deeper bounding-box audit detected the Review clipping described above; `body.scrollWidth` alone is insufficient when a parent clips overflow.
- A transient active-question divider regression found during integration was reported and corrected in the current worktree (`grid-template-columns: 1fr !important` and hidden divider below 768 px). It is not listed as open, but should remain covered by resize-without-refresh E2E.
- The already-verified responsive Practice card work showed no regression and is intentionally not duplicated as a defect here.

## Coverage gaps that allowed the defects

The current tests prove happy paths but do not currently cover:

- delayed final answer writes racing submission/section lock;
- protected data absence from the emitted static artifact;
- behavior of either Practice setup switch;
- direct/concurrent duplicate Full Mock start requests (the banner path was corrected during the audit);
- untimed completion between persistence ticks;
- Review child bounding boxes and control overlap at 640/560/390 px;
- keyboard shortcuts, fullscreen, or compact-rail actions;
- API failure recovery and absence of unhandled rejections.
