# Independent QA checkpoint

## 29 Dec 2026 · Resize and navigation checks after 7c726ba

Added three local browser workflows to `tests/e2e/qa.spec.ts`.

- Preserve a selected eight-question timed VR set while crossing the desktop/mobile breakpoint, switch to untimed by keyboard, keep invalid input blocked after resizing, then start two units against the isolated test API. Check the submitted configuration and the actual running exam.
- Open History and both mock catalogues from Practice shortcuts, return with Back and verify that the DM setup survives and no attempt is created.
- Check each line of Full Mocks performance availability text against the launch panel children at 1440, 1024, 1023, 769, 768 and 390 pixels, then restore desktop size. Use a trial click only. The current absolute overlap of the two centred areas is a risk until this browser check runs.

The QA file passes ESLint, TypeScript and the whitespace check. Playwright discovered 11 QA workflows. Browser execution belongs to the integrator. These checks cover local behaviour only and do not establish live visual parity. Resume with `npx playwright test tests/e2e/qa.spec.ts` on the isolated test database.

Updated: 29 Dec 2026 — active-question evidence-status audit

## Item audited

- `P0-PRA-001` — Category and timed/untimed Practice setup parity.
- Category has reliable retained evidence and a same-state 1440 × 1130 local capture.
- Active-question selected states and transitions remain unsuitable for a parity assertion because their authorised reference evidence is still missing.

## Evidence and outcome

- Independently inspected the retained/local Category pair and reproduced its visual metrics: mean absolute RGB difference `3.72`, changed pixels `7.93%`.
- Confirmed the Category pair has matching dimensions/state and masks only the account-identity top-bar region. Category's matched claim is supported.
- Found a false completion boundary: timed and untimed are marked matched/verified in persistent trackers even though only local 1280 px captures exist and the bug queue still requires paired references. Recommend partial visual status until those pairs exist.
- Found an evidence-description error in the Practice checkpoint: the test clamps 999 to 2 units / 8 questions, not 11 units / 44 questions.
- Added `tests/e2e/qa.spec.ts` to pin the authorised 769 → 768 → 767 desktop/mobile Practice breakpoint without starting an attempt.
- Full findings are in `evaluation/workstreams/autonomous-qa.md`.

## Tests

- `npx eslint tests/e2e/qa.spec.ts` — passed.
- `npx playwright test tests/e2e/qa.spec.ts tests/e2e/practice.spec.ts --list` — passed; two tests discovered.
- QA-owned `git diff --check` — passed.
- Read-only visual metric recomputation — passed; all recorded metrics reproduced.
- `npx playwright test tests/e2e/practice.spec.ts --reporter=line` — blocked before test execution by `tsx` IPC `EPERM`.
- Direct-loader API/Vite fallback — blocked by localhost listener `EPERM`; no browser assertion executed.

## Remaining work

1. Run `npx playwright test tests/e2e/qa.spec.ts tests/e2e/practice.spec.ts` where the fixture API and Vite listeners are permitted.
2. Keep `P0-PRA-001` in progress and timed/untimed visual parity partial until matched reference pairs are retained.
3. Audit timed, untimed and Start-transition reference/local pairs at the same CSS viewport, zoom and data state.
4. Correct the Practice checkpoint’s clamp description during integration.

## Precise restart point

Begin with the two-file focused Playwright command above. If it passes, inspect newly retained timed/untimed reference pairs; if it fails, record the first black-box mismatch and return it to the owning implementation worker without repairing code from QA.

## Parallel continuation checkpoint

Added QA-owned black-box assertions for:

- malformed and cross-subtest Practice session state recovering to the last valid step;
- Review Mai-card containment at 1440/1024/900/769/768/390;
- mock-instructions focus containment, Escape dismissal and trigger restoration;
- clicking each of the five observed sidebar links through the actual shell.

Current findings and queue recommendations are documented under `Parallel integration audit` in `evaluation/workstreams/autonomous-qa.md`. The most material immediate blocker is malformed Practice storage handling; the private-import lane's transient type failure was resolved and its stable synthetic gates pass, but real source inventory/import and provider wiring remain pending. The worktree contains 26 statically counted browser workflows, so the saved 19-test result is stale.

Verification: combined typecheck, 8 Vitest tests, focused Import/QA ESLint and QA-owned diff check passed. Playwright was not run. Execute the focused QA/owner command recorded in the report after the owning lanes address any expected failing assertions.

## Local question-provider audit checkpoint

Audited the opt-in `server/question-source.ts` provider and its synthetic unit test without changing implementation or tests. The default fixture-only selection, realpath containment, server-side answer stripping and explicit production-start guard are supported, but the provider is not ready for a real bundle.

Acceptance blockers recorded in `evaluation/workstreams/autonomous-qa.md`:

1. An imported section removes its fixtures from `questionById`, while Subtest/Full rehearsals still select those fixture IDs. A synthetic DM reproduction confirmed `fx-dm-01` becomes unresolvable.
2. Renderer validation accepts duplicate option IDs and a correct answer that matches no option, and does not require the importer provenance contract.
3. Approved images are copied under Vite's `public/` directory, so a static build can package ignored proprietary media without evaluating the provider's production guard.

Follow-up risks are incomplete composite versioning/stale-attempt handling, hard-coded Practice categories, and discarded imported asset metadata. Keep `P0-DATA-001` in progress until all three blockers and the generated synthetic regressions are resolved.

Verification passed: TypeScript, focused provider/import Vitest (10 tests), and provider/test ESLint. Playwright was intentionally not run. After implementation corrections, run `npm run typecheck && npm test -- --run tests/unit/question-source.test.ts tests/import/question-import.test.ts && npx eslint server/question-source.ts tests/unit/question-source.test.ts`.

## Calendar functional-partial audit checkpoint

Audited Calendar without changing implementation or reference evidence. Static inspection supports its isolation claim: cells are date-generated, no personal events/resources or account identity are embedded, resource controls are disabled, and no event mutation control or connected Calendar service exists. The Month grid, explicit unavailable Week body, reciprocal pressed states, month navigation and Today state are internally truthful. Visual parity remains unverified.

Added one QA-owned browser workflow that:

- permits only the existing `/api/bootstrap` XHR/fetch while Calendar controls are exercised;
- requires 42 numeric-only cells with no grid links/buttons or create/add/edit/move/delete/schedule actions;
- pins exact previous/current/next `en-GB` month labels and Today enabled/disabled behavior;
- requires Week to show only the explicit unverified boundary, and month navigation to restore Month semantics;
- checks the active desktop Calendar link and live resizing at 1024/769/768/480/390 with visible controls and no document overflow.

TypeScript, QA ESLint and diff checks passed. Playwright was intentionally not run. The worktree now contains 30 statically counted browser workflows. Integrator command: `npx playwright test tests/e2e/qa.spec.ts tests/e2e/sidebar.spec.ts`. Keep Calendar `functional-partial` and visually unverified until this executes and stable same-viewport reference imagery exists.

## Question-provider remediation re-audit checkpoint

Re-audited the integrated provider without changing implementation or tests. Confirmed fixes for same-section rehearsal resolution, unique/matching single-choice answers, strict five-statement answers, fixture-inclusive import versions, stale unfinished-attempt API blocking, dynamic bootstrap categories, private `data/imported/` media output, asset-file existence checks and the opt-in private/no-store asset route. The current ordinary Vite build contains no imported media.

Remaining findings are documented in `evaluation/workstreams/autonomous-qa.md`:

1. Empty and ragged table structures still pass provider validation; a synthetic empty table was accepted.
2. Asset URLs reach question payloads but active and Review renderers never consume `question.assets`, so image questions remain text-only.
3. The Vite public-asset guard ignores symlink entries while Vite's installed copy routine follows them; a legacy ignored symlink can bypass the refusal.
4. Stale unfinished attempts are correctly blocked by the API but still receive `CONTINUE`/resume affordances in Practice, Mocks and History because the UI does not compare attempt/current bank versions.
5. The asset route and stale-bank endpoint guards have no direct automated API coverage.

Non-browser checks passed: TypeScript, 15 Vitest tests, focused ESLint and production build. Playwright was intentionally not run. Keep `P0-DATA-001` in progress while table/media integration and the remaining safety/UX coverage are addressed. Integrator gate: `npm run typecheck && npm test && npm run lint && npm run build`.

## Latest integration-cycle audit

Independent read-only review of timed Practice expiry, private-import VR passage selection, Practice responsiveness/transitions, Results/Review, History and disabled sidebar catalogues is complete.

- **P1 blocker:** whole-passage selection is enforced by the API, but Practice enables timed/untimed counts from aggregate totals. A count can be visibly valid yet have no exact whole-passage composition. Expose reachable counts or enforce four eligible questions per imported passage, then add private-import server/UI integration coverage.
- **P2 races/integrity:** rapid Review bookmark toggles can enqueue the same stale value twice; Results does not share History/Mocks' hostile score validation; expired Practice is blocked in the visible UI but remains generically PATCH-mutable pending a timeout decision.
- **P2 accessibility:** disabled Learn/Skill Trainer/Interview button cards are skipped by sequential keyboard focus, so attribute-presence tests do not prove their unavailable description is keyboard-discoverable.
- **Resolved during audit:** fractional partial-credit History/Mocks display and Retry eligibility now use finite earned values; the hostile `0.2/5` workflow covers it.
- **Evidence boundary:** timeout action destinations remain unobserved on the reference, and CSS transition assertions are local evidence only. Do not promote either to 1:1 parity.
- **Data boundary:** no new credential or real-bank exposure was found. Existing `P0-SEC-001` public proprietary-evidence exposure remains unchanged.

Full findings: `evaluation/workstreams/independent-qa-latest.md`.

No Playwright or live-reference access was used, and no implementation/test/root-tracker file was modified.

## Active-question evidence-status audit checkpoint

Continued `P0-QS-001`, the highest-listed unresolved evidenced P0. The authorised and current local unanswered VR captures are both 1600 × 1000. A read-only audit reproduced identical fixed bands and colours plus the x=956–963, y=89–963 divider bounds, so the current pair supports static unanswered VR geometry.

Found a false completion boundary in `PARITY_MATRIX.json`: `EXAM-01` and `EXAM-03` are functionally `matched` even though the matrix itself, the reference inventory and the open P0 queue say selected/corrected, keyboard, calculator/pane and transition behavior still lacks equivalent live evidence. Recommend partial / verified locally until those authorised states are observed. Visual status remains partial.

No QA test was added because every reliable static fact from this pair is already pinned in the owning Questions workflows; the gap is missing reference interaction evidence, not missing local geometry coverage. No Playwright command, official attempt, source-bank access, implementation edit or root-tracker edit was performed.

Verification: `./status.sh` was blocked by host `sandbox_apply` `EPERM`; `git status --short` completed; PNG metadata/pixel sampling and static source/test/reference review completed; QA ESLint and the QA-owned trailing-whitespace scan passed.

Precise restart point: after the integrator reconciles the two overstated functional statuses, inspect newly authorised selected/corrected DM or SJT states or an existing completed mock transition. Do not repeat the settled unanswered VR raster audit and do not promote local Questions test passes to live parity.
