# Question-interface worker checkpoint

## 29 Dec 2026 — Active exam recovery

- Failed answers, flags, position changes and clock updates can be retried during the current visit. Newer values supersede failed writes for the same field. Retries preserve the original mutation time and set flags to the desired state, so a lost acknowledgement cannot invert the flag.
- Quit, Submit and switching to untimed mode wait for pending writes and retry failures before proceeding. Failed initial loads offer a retry. A late response from an earlier visit cannot redirect the current visit or overwrite its save status.
- Final Next opens the existing navigator in local mock rehearsals. Official final-question transitions and live visual parity remain unverified. No official attempt was started.
- Added five synthetic browser cases and extended the save-error test. TypeScript checks for app and node and focused ESLint passed. Playwright listed 22 question tests. Browser execution and regression remain with the integrator.
- Recovery relies on the shared absolute flag save parameter. Failed requests awaiting retry are held in memory and may be lost on forced reload or tab closure.

Updated: 27 Dec 2026 — parallel continuation

## Selected item

`P0-QS-001` / `EXAM-02`: reproduce the retained unanswered Decision Making renderer evidence at the 1800 × 1100 capture canvas. This is still partial, not matched: the archive proves static pixels but not CSS viewport/zoom, selected states or interaction semantics.

## Implemented in owned paths

- `src/pages/Exam.tsx`
  - DM and QR stimulus questions now remain in one full-width canvas; the prior implementation incorrectly applied the VR split pane to every stimulus.
  - Non-split stimulus text is retained inline above the prompt.
  - DM five-statement markup now exposes the measured statement/target regions while preserving visible per-row response updates.
  - Footer text now uses the observed `Previous`, and the observed yellow `Next` presentation has a dedicated class. Final-question behavior was not changed because the resulting reference state is unverified.
- `src/styles/questions.css`
  - Added the observed `#2b6ca5` header/footer and `#80aee1` utility bar with the one-pixel white separator.
  - Added the measured 510 px statement / 82 px target / 16 px gap layout, including 45 px one-line rows and 16 px row gaps.
  - The integrator rejected a decorative 102 × 136 px shared bank because its input semantics are unverified; the fixture's per-row Yes/No controls remain visible and usable instead.
  - Added a contained narrow-width fallback without claiming responsive reference parity.
  - Selected-target presentation remains local-only and is not claimed as reference-matched.
- `tests/e2e/questions.spec.ts`
  - Added exact 1800 × 1100 shell/body and DM statement geometry assertions for both retained renderer classes, plus white-at-rest/yellow-pointer-hover Next styling.
  - Added correction, partial-completion, reload persistence and 390 px containment coverage.
  - Screenshots are attached to Playwright results rather than written into shared `evaluation/` paths.

## Evidence used

- `evaluation/workstreams/autonomous-reference.md`.
- Retained authorised DM captures `001.png`, `005.png` and `035.png` from `/Users/leoooooshin/Downloads/UCAT-Kit/DM/data/DM/attempts/20261220-145426-974272/`.
- No official attempt was started, continued, answered or submitted; no existing question database was opened.

## Verification

- `npm run typecheck` — passed.
- `npx eslint src/pages/Exam.tsx src/components/CalculatorPanel.tsx tests/e2e/questions.spec.ts` — passed.
- `npm test` — passed, 2 tests.
- `npm run build` — passed.
- `npx playwright test tests/e2e/questions.spec.ts --list` — passed; 2 focused tests discovered.
- `git diff --check -- src/pages/Exam.tsx` — passed.
- `PW_REUSE_SERVER=1 npx playwright test tests/e2e/questions.spec.ts --project=desktop-chrome` — blocked before test execution. The configured `tsx watch` server cannot create its IPC pipe in this worker sandbox (`EPERM`), localhost is inaccessible from command execution despite host listeners, and no approved browser surface was available through computer control.

## Remaining work and precise restart point

1. The sequential integrator should run `npx playwright test tests/e2e/questions.spec.ts --project=desktop-chrome` in its browser-capable environment and inspect the two attached 1800 × 1100 screenshots before accepting the geometry.
2. If assertions pass, compare the unanswered local DM statement and single-choice captures against retained `005.png` and `001.png`; keep `EXAM-02` partial until that rendered comparison is inspected.
3. Obtain authorised live evidence before changing shared-bank input method, selected/corrected/flagged colours, keyboard behavior, scroll persistence or final-question `Next` behavior.
4. Keep SJT unverified; this cycle intentionally did not change its existing split decision.

## Parallel continuation

- Compared the retained 1600 × 1000 VR capture with the current local capture. The reference divider occupies x=956–963, so its 8 px width is centred at the 60% boundary (x=960); the local grid incorrectly began the divider at x=960 and shifted the complete answer pane four pixels right.
- `QuestionView` now treats `leftWidth` as the divider centre and subtracts half the 8 px divider width from the first grid track. Pointer dragging already reports the intended centre, so the correction applies to both the initial state and dynamic resizing without hardcoding a viewport width.
- Added a focused synthetic-fixture assertion for the retained 1600 px geometry and for a dragged divider centre. Playwright execution remains the integrator's responsibility.
- Verification: `npm run typecheck`, owned-file ESLint and `git diff --check` all passed. The integrator still needs to execute the three focused Playwright workflows.

## Final-question Next visibility

- Retained VR #308 question 42, DM #37 question 35 and QR #68 question 35 all visibly preserve the `Next` label and arrow; they do not relabel it to Finish or remove it.
- The local shared footer rule hid every disabled button, so the final-question `Next` disappeared. `src/styles/questions.css` now keeps only the disabled terminal Next control visible with the observed white-at-rest and `#ffff00` pointer-hover colours.
- Its action remains disabled because the resulting reference interaction is still unverified. No submission, finish or navigator behavior was invented.
- The retained-canvas workflow now moves the synthetic DM attempt to its final position and asserts that Next is visible, disabled, white at rest and yellow on pointer hover.

Integrator test: run `npx playwright test tests/e2e/questions.spec.ts --project=desktop-chrome`; all three workflows must pass, including the new terminal-control assertion.

## Safe active-question media rendering

- Added a Questions-owned media renderer that displays only assets whose runtime role is exactly `question` and whose path matches the guarded same-origin `/api/imported-assets/{vr|dm|qr}/...` image route.
- `source-capture`, explanation/unknown roles, external URLs, data URLs, traversal-like paths and unsupported extensions are omitted from the active question without initiating an image request.
- Each displayed image has a stable accessible name from its optional `view` description, falling back to `Question image N` when no description exists.
- Failed image loads are replaced by a visible `role="img"` unavailable state whose accessible name retains the intended image name.
- Media is bounded by the answer pane with intrinsic aspect ratio, maximum viewport-relative height and a 390/768 px narrow-screen constraint. No source-bank media was opened or used.

`tests/e2e/questions.spec.ts` now injects a generated synthetic question response and one in-memory PNG. It requires:

- the valid `question` image and its accessible name;
- a named fallback for a missing question image;
- no rendering or request for source-capture, explanation-role or external-url assets;
- answer-pane containment and no document overflow at 1280, 768 and 390 px without refresh.

Static verification: TypeScript, owned-file ESLint, production build and diff checks passed. The shared provider assertion was subsequently stabilised by its owning lane, and the combined Vitest gate now passes. The media workflow is included in the successful focused browser run recorded below.

The schema-3 private bundle contract can carry explicitly reviewed `question`, `explanation` and `source-capture` roles from its schema-2 human-review manifest. This renderer consumes only `question`; that classification remains separate from explanation/source-capture media.

## Active-question interaction and responsive execution

Focused browser execution is now available. Final command:

`npx playwright test tests/e2e/questions.spec.ts --project=desktop-chrome --reporter=line --output=test-results/questions-phase --trace=off`

Result: **6 passed**.

Implemented/tested within owned paths:

- The VR divider retains its observed 8 px geometry, responds to pointer dragging and preserves the dragged 55% centre ratio at 1440 and 1024 px. It disappears into a contained single-column layout at 768 and 390 px, then restores the same ratio when resized back to desktop without refresh.
- A synthetic long VR passage proves desktop stimulus-pane scrolling, narrow-layout question-canvas scrolling and zero document-level horizontal overflow at 1440, 1024, 768 and 390 px. Only one document navigation occurs; all width changes are live.
- Calculator opening now moves focus from the keyboard-activated trigger into its close button and restores focus to that trigger when closed. Native button focus plus Enter performs `4 + 4 = 8`; no direct arithmetic-key mapping was added.
- Existing Navigator Enter/Escape behavior is now pinned in the focused suite: keyboard activation opens it, its close control receives focus, Escape dismisses it and focus returns to Navigator.
- Unobserved `f`, `1` and `ArrowRight` question shortcuts are explicitly inert: they do not flag, answer, navigate or open the calculator. This prevents local behavior from being mistaken for observed MedEntry keyboard semantics.

Exact execution issues and resolution:

1. The first expanded run collided with another process cleaning the shared Playwright trace directory and failed during artifact disposal before an application assertion. Re-running with an isolated output directory and traces disabled removed that infrastructure race.
2. The first scroll assertion expected `.exam-body` to own narrow-layout scrolling. The rendered CSS correctly uses `.question-layout` as the contained mobile scroll owner. The assertion was corrected to the observed DOM/CSS owner; no application scroll behavior was changed.
3. The final isolated run passed all six workflows, including retained DM geometry, response correction, divider dragging/resizing, calculator/focus and inert keys, live scrolling/reflow, and media filtering/fallbacks.

Final non-browser gates also pass: TypeScript, 22 Vitest tests, owned-file ESLint, production build and owned diff check.

Evidence boundary: retained captures do not show calculator-open state, keyboard shortcuts/focus, narrow responsive layout or scroll persistence. These tests verify safe local functionality and accessibility only; they do not promote those behaviors to MedEntry parity. No custom answer, navigation, flag, calculator or divider keyboard shortcut was invented. Selected/corrected visual states and final-question action remain unverified.

## Retained VR/DM/QR capture-for-capture audit

The current synthetic unanswered screens were captured before this correction pass at the same retained raster canvases:

- VR: 1600 × 1000, reference `VR/source-screenshots/attempt-66862158/001.png`.
- DM single choice: 1800 × 1100, reference `DM/data/DM/attempts/20261220-145426-974272/001.png`.
- DM five statement: 1800 × 1100, reference `DM/data/DM/attempts/20261220-145426-974272/005.png`.
- QR table: 1800 × 1100, reference `QR/data/QR/attempts/20261222-113952-352121/001.png`.

The pre-fix local screenshots are in `test-results/questions-visual-current/`. Reference-left/local-right evidence and measured samples are in `test-results/questions-visual-evidence/`; these are descriptive evidence rather than a pixel-diff acceptance gate because the authorised captures and isolated fixtures intentionally contain different questions.

High-confidence findings and owned corrections:

- Header, white separator, utility bar, body and footer band dimensions and sampled colours already match exactly: `52/1/34/body/35` px and `#2b6ca5`, `#fff`, `#80aee1`, `#fff`, `#2b6ca5`.
- The VR split boundary was already centred correctly at 60%: divider x=956–963. The local rail was incorrectly `#0b86c3` and y=87–964; all sampled retained VR questions use `#006daa` and y=89–963. The owned override and E2E assertion now pin the retained colour, two-pixel top inset and one-pixel bottom inset.
- The local single-choice radio row was shifted inward: visible control/letter began at approximately x=27/x=55, while retained DM and QR begin at x=22/x=45 with answer copy around x=88. Removing row/input inset, using a five-pixel flex gap and a 38 px letter column now produces element bounds x=20/42/85 and the corresponding retained visible-glyph alignment. The 43 px option-centre step was already correct.
- DM target fill is now the exact retained `#bab1b1`. Statement typography uses a 22.5 px line box with 10 px block padding so one-line rows remain 45 px and two-line rows reach the retained 67 px; 510/82/16 column geometry and 16 px row gaps remain pinned.
- The square-grid icon was not the retained glyph for either question position or Navigator. Position now uses the observed database-stack shape; Navigator uses the observed segmented loader shape. Previous/Next now use the observed shafted arrows instead of bare chevrons.

Evidence boundaries remain explicit:

- The retained five-statement screens prove a separate 102 × 136 shared Yes/No bank and blank grey targets, but not its drag/click/keyboard assignment semantics. Per-row fixture inputs remain functional and are not claimed as parity.
- Fixture stems, option counts, account title, attempt number and timers intentionally differ from the archived account-specific content.
- Selected, corrected, submitted, populated-target, keyboard-focus, flag, calculator-open and SJT states remain unverified and were not invented.

The pre-correction capture command completed **7/7** focused Questions workflows. After the corrections, the parent requested no worker Playwright execution to avoid shared-server contention. The integrator must run:

`QUESTION_VISUAL_AUDIT_DIR="$PWD/test-results/questions-visual-postfix" npx playwright test tests/e2e/questions.spec.ts --project=desktop-chrome --reporter=line --output=test-results/questions-postfix --trace=off`

It must verify the new divider y/height/colour assertion, compact option-column assertion, target fill assertion, and regenerate the four post-fix comparison canvases.

## Attempt-scoped active media contract

The renderer now accepts active media only when all of the following are true:

- the asset role is exactly `question`;
- its URL is `/api/attempts/{current UUID}/imported-assets/question/{vr|dm|qr}/{allowlisted image file}`;
- the URL contains no query, fragment or extra path segment.

The current attempt UUID is compared rather than accepting any syntactically valid attempt. Unscoped legacy URLs, another attempt, uppercase/wrong route role or section, explanation/source roles, external origins and data URLs are filtered before an image request. The focused synthetic test keeps the valid image and missing-image fallback and adds rejection assertions for each forbidden form.

Final non-browser gates after both visual and route changes:

- `npm run typecheck` — passed.
- `npm test` — passed, 24 tests.
- owned-file ESLint — passed.
- `npm run build` — passed.
- owned diff check — passed.

## Active-question lifecycle audit

A static and synthetic-test audit found concrete concurrency and teardown defects in the prior active-attempt client:

- Response saves were queued, but navigation, flag changes and ten-second untimed autosaves bypassed that queue. A slower full-attempt response from navigation could therefore replace an optimistic answer with an older server snapshot.
- Navigation and flag saves replaced the complete client attempt with whichever server response arrived last, so rapid actions could move the displayed index or responses backward.
- A load, save, submit or next-section request from an old/unmounted attempt could still call setters after the route changed. An old response-save completion could specifically merge its response map into the new attempt.
- The untimed autosave interval discarded its promise without a rejection handler.
- Manual submit, timed expiry and double activation shared no synchronous lock. Two same-tick submit activations could issue duplicate finalisation requests. `START NEXT SECTION` had the same state-only race.
- The timed 250 ms interval depended on the entire mutable attempt and was torn down/recreated for every answer, flag or position change.
- Divider drag installed global pointer listeners with no `pointercancel` path and no unmount cleanup.
- `END REVIEW` left the Navigator and confirmation mounted as two simultaneous `aria-modal` dialogs with competing focus traps.
- Dialog and calculator teardown attempted to focus controls even after those controls were detached or disabled.

Owned corrections:

- Answer, position, flag and elapsed-time writes now use one ordered queue. Optimistic UI state is still immediate, but no full server response is allowed to clobber newer local fields. A failed write remains sticky and blocks finalisation until reload.
- Every optimistic mutation is mirrored into an attempt ref synchronously. Async completions check both mounted state and attempt identity before changing UI. Route changes invalidate the prior load and reset per-attempt queue/failure/busy state.
- Submission and next-section transitions use attempt-scoped synchronous locks in addition to disabled controls. Submission first drains the mutation queue, snapshots the current position/time, and only then finalises once. Untimed autosave does not enqueue during finalisation.
- The timed interval now depends only on attempt identity/status/mode/deadline and the stable finaliser. Existing interval cleanup remains intact; response/flag/index changes no longer churn the timer.
- Divider cleanup is retained in a ref, handles `pointerup` and `pointercancel`, releases capture, and runs on QuestionView unmount.
- Opening confirmation now removes Navigator first. Focus restoration is conditional on the original control still being connected and enabled.

Focused regression additions in `tests/e2e/questions.spec.ts` (not executed in this worker per parent instruction):

1. Hold the first answer PATCH open, press Next, prove the UI advances optimistically while no position PATCH starts, release it, then prove response-before-position request order and reload persistence.
2. Dispatch two synchronous submit clicks while the submit POST is held; require one request, one modal, disabled confirmation controls, and one results navigation.
3. Hold attempt A's GET, route to attempt B, then release A; require that A never replaces B.
4. Cancel a live VR divider drag with `pointercancel`, move the pointer again, and require the divider centre to stay fixed.

Integrator command remains:

`npx playwright test tests/e2e/questions.spec.ts --project=desktop-chrome --reporter=line --output=test-results/questions-lifecycle --trace=off`

No new live state was inspected and no visual parity value changed in this lifecycle pass. Calculator arithmetic shortcuts/Escape, selected/corrected styling, submitted-state rendering and SJT behavior remain outside the evidence claim.

Lifecycle-pass non-browser gates:

- `npm run typecheck` — passed.
- `npm test` — passed, 25 tests.
- owned-file ESLint — passed.
- `npm run build` — passed.
- owned diff check — passed.

## Observed timed-Practice expiry decision boundary

New authorised live evidence established that an ordinary timed Practice attempt does not silently grade at zero. The active question remains visible, its header changes to a continuously increasing `Overtime mm:ss`, and a non-dismissible legacy-blue `Time Expired` dialog requires one of two explicit decisions: `Switch to untimed mode` or `Submit for grading`.

Owned implementation:

- `src/pages/Exam.tsx` now opens that blocking decision boundary only for ordinary Practice. Subtest and Full rehearsal expiry retain their prior automatic section/finalisation behavior.
- Expiry closes any lower-priority dialog so only one `aria-modal` surface remains. Escape is intentionally inert; the two decision buttons are focus-trapped and the first receives initial focus.
- Both decisions use the existing attempt-scoped single-flight locks. Switching waits for every queued answer/position/flag write, refuses to continue after a sticky save failure, then consumes the root-owned atomic `switchToUntimed` API response and starts elapsed timing from its authoritative value. Submission uses the same queued-write drain and durable finaliser as the established End Review path.
- The question canvas remains mounted behind the transparent overlay. While the decision is open, underlying answer, navigation and flag handlers are inert even if invoked programmatically.
- `src/styles/questions.css` adds the observed 580 px square-corner blue modal, white title separator, information mark, white outlined controls, and a contained narrow-screen fallback without dimming the question surface.
- `tests/e2e/questions.spec.ts` adds a synthetic workflow that holds an answer PATCH open across expiry, proves Switch waits and stays single-flight, verifies answer persistence after switching/reload, then independently holds Submit and proves one finalisation request, disabled controls and inert Escape.

Evidence limits:

- The live reference did not invoke either decision, so their destinations remain locally verified against the isolated server contract rather than claimed as observed reference parity.
- The responsive fallback is a safe local containment rule; only the captured desktop modal geometry is reference-evidenced.

Worker verification (Playwright intentionally left to the sequential integrator):

- `npm run typecheck` — passed.
- owned-file ESLint — passed.
- owned diff check — passed.
- Integrator: run `npx playwright test tests/e2e/questions.spec.ts --project=desktop-chrome --reporter=line --output=test-results/questions-time-expired --trace=off`.

### Timeout-decision failure recovery

A second resilience pass keeps the observed modal useful when either external decision fails:

- Each action clears only stale prior feedback when a retry begins. A rejected switch or submit leaves the same non-dismissible dialog mounted and exposes the exact API error through one `role="alert"` region.
- The clicked decision control regains focus after its busy state is removed. Focus restoration checks that the control is still mounted and enabled, so successful navigation or a successful switch does not target a detached button.
- The submission wrapper retains the existing synchronous attempt lock; two same-tick activations still issue one submit. Switching retains its separate synchronous lock and queued-write drain.
- The new synthetic E2E independently fails the first switch request and first submit request, verifies modal/error/focus recovery, then retries each action once. It requires exactly two requests total per decision (one failed request and one successful retry), an active untimed attempt after switching, and one final Results navigation after grading.

Static verification after this pass: TypeScript, owned-file ESLint and owned diff checks pass. Playwright remains assigned to the sequential integrator.

### Timeout dialog responsive containment

The timeout workflow now has a no-refresh resize contract at `1920 × 1080`, `1440 × 900`, `1280 × 800`, `1024 × 768`, `768 × 800`, `600 × 800` and `390 × 844`:

- The desktop dialog remains exactly 580 px wide from 768 px upward, preserving the observed legacy-blue proportions.
- Below that space it keeps a 16 px viewport gutter on both sides. At 600 px and below the two decisions become a full-width vertical stack so neither label or hit target is compressed or clipped.
- A viewport-relative maximum height and internal vertical overflow protect both decisions on constrained-height windows without changing the desktop appearance.
- The synthetic E2E resizes one live expired attempt through all seven viewports without navigation or reload. At every size it asserts that the dialog and both action bounds are inside the viewport/modal, the blocked question canvas stays inside the viewport, and document horizontal overflow remains at most one rounding pixel.

Evidence boundary: the authorised live capture establishes the desktop 580 px form and transparent question underlay. The 600/390 stacking and other breakpoint behavior are safe locally verified containment rules, not claimed as matched reference behavior until equivalent live resize evidence is retained.

Static verification: TypeScript, owned-file ESLint and owned diff checks pass. Focused Playwright remains assigned to the sequential integrator.

### Static-demo timeout persistence audit

The timeout client contains no server-only branch: `api.switchToUntimed`, queued `api.save`, `api.submit` and `refresh` resolve through the same adapter-selected surface. The static adapter already preserves expired ordinary Practice as active until an explicit choice, writes a switch atomically to local storage, and finalises repeated submit calls idempotently.

Questions-owned browser coverage now imports the browser demo adapter directly inside a real page context and verifies its storage boundary without using the Express API:

- A timed Practice record is moved past its deadline in `medentry-qbank-phase1-attempts`; `demoApi.attempt` keeps it active and timed.
- `switchToUntimed` persists active/untimed/null-deadline state plus authoritative elapsed time. A full page reload and fresh adapter read returns the identical persisted timing state.
- A second expired timed Practice record is submitted twice through the demo adapter. Both calls return the same immutable submitted snapshot, local storage contains one record for that attempt, and a page reload returns the identical result.
- UI-level single-flight, queued-write drain, failure recovery and duplicate-click protection remain covered by the adjacent timeout browser workflows; those locks sit above the adapter and therefore apply to both server and static builds.

Evidence/ownership limit: the Questions role cannot edit `tests/static/static-preview.spec.ts`, and the canonical static config only discovers `tests/static`. This browser-adapter test runs from the Questions suite against the exact demo module and browser local storage, but it is not a substitute for a full built `VITE_STATIC_DEMO=true` UI workflow. The sequential integrator or static-suite owner should mirror the two visible modal choices in the canonical static preview gate before promoting static UI parity.

Static verification after the audit: TypeScript, owned-file ESLint and owned diff checks pass. Playwright remains assigned to the sequential integrator.

### Timed-Practice mutation boundary

The server now distinguishes a save that was initiated before ordinary timed Practice expired from a new answer, flag or index mutation initiated after the deadline:

- The browser server adapter adds `mutationInitiatedAt` when each PATCH request is initiated. The server accepts an in-flight request that arrives late only when that integer timestamp belongs to the active timing interval and is earlier than the persisted deadline.
- Once the deadline has passed, a missing, malformed, pre-start or post-deadline timestamp fails closed before any part of the PATCH is written. A combined request therefore cannot leak `reviewMeta` while its active-attempt mutation is rejected.
- The timeout submission path's final current-index snapshot is accepted only when it is identical to the persisted index and returns without a database write. A changed post-expiry index is still rejected, while the no-op snapshot can safely precede the explicit grading POST.
- `reviewMeta`-only writes retain their established independent contract, including submitted Review notes. Explicit timeout decisions (`switch-to-untimed` and `submit`) remain separate atomic POST operations.
- The test-only forced-expiry helper records the instant expiry was forced as its mutation cutoff. This preserves the semantics of a request intercepted before forced expiry and delivered afterwards without weakening the production deadline check.
- No SQLite migration is required. Direct/legacy clients remain compatible before the deadline; after expiry they must provide a valid pre-deadline `mutationInitiatedAt` to deliver an already in-flight mutation. The bundled browser adapter supplies it automatically.

Focused API coverage was added for accepted pre-expiry/late delivery, rejected post-expiry and missing timestamps, atomic rejection of a combined metadata payload, and retained review-metadata-only behavior. Subtest and Full Mock expiry still pass through their existing automatic submission/transition path before this Practice-only guard.

Non-browser verification for this pass: TypeScript passed; owned-file ESLint passed; all 89 unit tests passed; and an isolated test-server API smoke check returned `200` for the pre-expiry in-flight mutation, `400` for post-expiry and unstamped mutations, `200` without an `updatedAt` change for the final no-op index snapshot, `200` for review metadata, and `200` with submitted state for the explicit grading decision. Playwright was intentionally not run by this worker.

### Canonical active-question resize and overlay containment

A Questions-owned responsive pass now covers the complete requested no-refresh viewport sequence: `1920 × 1080`, `1440 × 900`, `1280 × 800`, `1024 × 768`, `768 × 720`, `600 × 760` and `390 × 844`.

- The fixed header, toolbar, question canvas and footer are bounded to the dynamic viewport and their flex children may not create a document-wide horizontal scroll surface.
- Desktop split questions retain the divider above 768 px; the existing contained single-column question canvas remains authoritative at 768 px and below.
- Calculator and ordinary-Practice Navigator panels now have explicit small-window containment. The calculator receives a viewport-relative height limit and internal vertical scrolling; the Navigator uses narrow gutters, denser owned padding and a bounded status-table scroll region.
- Utility, footer and Mai state changes use paint-only 160 ms easing. Navigator and calculator entry use a short 180 ms transform/opacity transition. Divider geometry and question navigation are deliberately not animated. Every added transition is removed by `prefers-reduced-motion`.
- A new browser workflow measures all four fixed bands, every visible footer control, document overflow, divider/title mode, timer and flag controls at all seven sizes. It opens, bounds and closes both Calculator and Navigator at every size without reload, then verifies the reduced-motion contract and exactly one document navigation.

This pass establishes safe local responsiveness and accessibility. Equivalent live reference resize evidence for these overlays and narrow active-question layouts is still unavailable, so it does not promote those states to visual parity.

Worker verification:

- `npm run typecheck` — passed.
- owned TypeScript/TSX ESLint — passed.
- `git diff --check` for owned implementation/test files — passed.
- `npx playwright test tests/e2e/questions.spec.ts --list` — passed; 16 workflows discovered.
- Per worker ownership rules, focused Playwright execution remains assigned to the sequential integrator. Run `npx playwright test tests/e2e/questions.spec.ts --project=desktop-chrome --workers=1` before accepting this checkpoint.
