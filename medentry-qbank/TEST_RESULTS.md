# Latest verification results

Date: 29 Dec 2026

## Integration after 22465e4

TypeScript, ESLint and a separate production build passed. The regression command reached 114 passing tests out of 121. All 107 product tests passed. The seven failures are macOS supervisor checks under local sandbox restrictions. Playwright discovered 144 server tests and 3 static tests. The local server failed at the tsx IPC listener and all three existing comparison images are stale.

GitHub Actions run 52457811598 timed out waiting for a hosted Mac. Browser and product checks now run on Linux independently of the Mac supervisor job. Check the run attached to the next commit before marking any browser or visual item verified.

## Follow-up on qbank-integration after 7c726ba

The full regression stopped at the unit stage. TypeScript and ESLint passed. Of 114 tests, 107 passed and seven supervisor tests failed under macOS restrictions on nested sandboxing and process inspection. The lifecycle test now creates six synthetic manifests in an isolated test project. It no longer enumerates an operator's private import directory.

The eight product test files passed all 100 tests separately and the production build succeeded. Playwright discovered 134 server workflows. Fresh browser execution is still required. The local environment denied loopback listeners and Chrome exited on launch. The desktop task also failed to load the native Rolldown binding. The visual comparison command rejected stale Attempt Details, Answer Review and Practice Category captures. It now generates masked side-by-side views in the ignored diff folder for each fresh pair. Never reuse the old figures as current results.

## Earlier integration gate based on 1359db7

Command: `npm run test:regression`; downstream build, browser and visual components were continued separately after the canonical command stopped at Vitest.

| Gate | Result |
| --- | --- |
| TypeScript | passed |
| ESLint | passed |
| Unit suites | failed; 9 files, 98 passed and 7 failed |
| Production build | passed separately after the failed canonical command |
| Server browser E2E | 124 passed, 0 failed; sequential, one worker; bounded retry unused |
| Static production-preview E2E | 3 passed, 0 failed |
| Visual comparison | 3 passed, 0 failed |
| Overall | failed; orchestration-runtime unit blockers remain |

TypeScript and lint passed. The first lint attempt exposed an unsafe traversal of `data/imported/`; the global lint configuration now excludes private imported data, legacy private public assets and untrusted `.orchestrator` state, and lint then passed. Vitest stopped the canonical chain with seven failures in `tests/unit/orchestrator-security.test.ts`: this host denies nested `sandbox-exec` and process fingerprinting, and one lifecycle test attempted to enumerate the private imported-data boundary. The integrator did not bypass those safeguards. The other 98 unit tests passed.

The separately continued server workflows ran sequentially in one desktop-Chrome worker. They cover Practice setup, renderer-aware answer integrity and recovery, active questions, Results/Review, Subtest and Full rehearsal mocks, History, responsive resizing without refresh, and the evidenced non-QBank sidebar boundaries. One bounded retry is configured for transient browser/context teardown stalls; all 124 workflows passed. The three static workflows exercised the built GitHub Pages adapter with synthetic Phase 1 data, timed-expiry decisions, stale-bank saves and direct deep-link rejection.

Focused product regression checks passed in the continued browser run:

- Practice: 15/15, including the exact no-refresh setup viewport states, semantic setup steps, authoritative Bootstrap gating, pending-Start control locks, delayed start/clear route protection, partial batch-clear recovery and timed Time Expired decisions.
- Questions: 17/17, including ordered/queued response writes, route-load races, accessible save/transition failures, timer integrity, responsive overlays, calculator behavior, VR divider/scroll behavior, attempt-scoped media, exact whole-passage selection, the authorised Navigator/Quit/Prescore/End Review sequence and the isolated Full rehearsal transition/reload/finalisation workflow through 320 px.
- Mocks/History: 17/17, including retryable Bootstrap failures, authoritative score truth and fractional scores, History geometry, official-progress isolation, route-switch reset, responsive catalogue containment, delayed mutations, cancelled-success reconciliation, out-of-order Bootstrap protection and hostile/stale official-mock fail-closed behavior.
- Results/Review: 16/16, including retryable initial-load failures, malformed date/timing/answer-key fail-closed states, shared score truth, rapid bookmark serialization, partial-credit retry eligibility, dead-retry omission, truthful unavailable scores, reviewed-status rollback/recovery, route guards, stable `Not yet reviewed` snapshots, official filters, notes, role-scoped media and measured completed-Review answer badges/unanswered five-statement DM behavior.
- Sidebar/shell: 26/26, including semantic catalogue cards, retained-reference SVGs, the local avatar/wordmark, smooth 256→64 brand/label/subnavigation motion, reduced-motion fallback, active state, route/Back-safe mobile scroll locking and closure, responsive/mobile routes, privacy-safe Community representation and the non-transmitting Chat boundary.
- Attempt integrity: 14/14, covering authority grammar, mutation/index scoping, atomic renderer-aware answer validation, valid partial DM progress, queued pre-expiry versus overtime decisions, stable retry deduplication, submitted chronology/immutability, attempt/definition contracts, active-section Full timing and legacy migration.
- Independent QA: 8/8, including truthful missing score/review/date/legacy-timing states and Results containment from 1440 through 390 pixels.
- Integrated QBank: 11/11.
- Orchestration security/lifecycle: 7/14 passed and 7/14 failed under the current host. `P1-AUTO-001` remains in progress; prior synthetic lifecycle results are not acceptance for this real cycle.

## Visual comparison

| Comparison | Mean absolute RGB difference | Changed pixels above threshold | Result |
| --- | ---: | ---: | --- |
| Attempt Details | 5.92 / 8 maximum | 10.71% / 13% maximum | passed |
| Answer Review | 16.32 / 17 maximum | 12.58% / 14% maximum | passed |
| Practice Category | 3.71 / 5 maximum | 7.93% / 10% maximum | passed |

These passes apply only to the named retained reference/local pairs. They do not establish visual parity for timed/untimed setup, selected/corrected question states, official mock transitions, or unpaired sidebar pages.

## Product fixes verified by passing components

- Timed ordinary Practice now reaches an explicit Time Expired decision in both server and static production-preview adapters. Queued writes initiated before expiry drain before submission, while overtime response, flag, position, elapsed and submit mutations fail closed.
- The client write queue stamps `mutationInitiatedAt` when an action enters the queue instead of when network delivery starts. This preserves a controlled-client pre-expiry action across delayed delivery; the value is not a server-authenticated timestamp and remains forgeable by a hostile loopback caller.
- Active-question overlays remain usable through seven responsive no-refresh viewport states.
- VR synthetic metadata represents exact whole passages, and the passage-atomic selection oracle remains among the 98 unit tests that passed; the failed tests were isolated to orchestration runtime behavior.
- Server and static adapters share renderer-aware response validation. Unknown or non-string option answers, empty/malformed DM maps, unknown statement IDs and values outside `Yes`/`No` are rejected atomically without changing answers, flags, position or review metadata; valid partial five-statement progress remains supported.
- Practice waits for authoritative Bootstrap category metadata before exposing or validating setup, rejects empty metadata as completion, clears stale Start errors after configuration edits and locks mutable setup controls while Start is pending.
- The isolated Full rehearsal preserves focus and single-flight section submission across transition reload, catalogue resume, locked-section handoff, final Results/History routing and 320 px containment; no official mock attempt or unverified official break UI was used.
- Results and Review expose retryable initial-load failures, reject malformed date/timing and empty-answer-key outcomes, and retry failed reviewed-state writes only after real question navigation without clearing unrelated errors.
- Shell brand/sidebar/subnavigation and mobile menu transitions now remain bounded and route-safe, with body-scroll restoration and a complete reduced-motion fallback. Exact Museo Sans remains blocked pending a licensed font asset or authorised kit.
- Independent phase-4 QA found no new confirmed product blocker after reviewing the settled changes.
- One score-truth contract now feeds Results, History and Mock surfaces. Valid fractional scores remain fractional, while missing or impossible values render unavailable.
- Rapid bookmark toggles serialize so an older response cannot overwrite the latest intent.
- History result geometry matches the evidenced responsive structure and no longer assumes integer scores. Malformed submitted/updated timestamps remain usable, display `Submission date unavailable` and cannot leak through date-range filters.
- Official Mock start/continue routes fail closed even when hostile or stale Bootstrap state claims eligibility; no official attempt was consumed.
- Static catalogue cards use semantic non-action markup when they have no behavior.
- Community uses a privacy-safe observed shell. Chat body evidence was obtained, but the local replica remains deliberately non-transmitting at the connected-service boundary.
- History activity tabs use the observed direct routes and survive Back/reload; Questions rows are whole-row review links with explicit reviewed state and stable attempt numbering.
- Review exposes the observed filter labels, rebuilds `Not yet reviewed` from authoritative metadata when applied, keeps that rail stable through navigation, rolls back failed reviewed-status writes, and retains Report on mobile.
- History shows `Score unavailable` when a submitted score is absent instead of fabricating `0/n`.
- Untimed question timers derive from a wall-clock anchor, timed countdowns initialize from their deadline, and stale overlays/timers reset when the attempt route changes. Calculator chaining, decimal/error recovery, Escape focus restoration and 320 px containment pass.
- Results remains contained through the desktop-to-mobile transition band, including 1024, 960, 900 and 769 pixels.
- Mock metric/scope controls change visible unavailable-state copy and no longer show a fabricated numeric axis.
- Home has an honest local route; visible shell utility/account chrome is explicitly unavailable instead of decorative or silently routed.
- Final-question Next preserves only the observed visible label/icon; unsupported disabled, hover and activation behavior was removed.

- Review no longer reloads and resets its filter when question-route navigation changes React Router's `navigate` identity.
- Review's compact navigation rail now reuses the same dedicated shell SVGs as the signed-in sidebar while preserving accessible names and route behavior.
- Exam DM choices expose labelled radio groups, imported question tables carry captions, active save/section failures are announced, Review's keyboard-resizable separator publishes its current value, Results charts and view toggles expose their state, and the mobile shell menu restores focus on Escape.
- Question lifecycle cleanup uses the isolated test reset endpoint; submitted history remains correctly immutable to the production delete API.
- Approved private media persists a SHA-256 `contentDigest`, requires that digest in each immutable filename, and is rehashed at import, provider load and asset serve time. Changed bytes are rejected, re-approved replacements receive a new content-addressed path, and historical media is never overwritten.
- Imported-bank versions are computed from ordered canonical semantic content: formatting, timestamps, key order and asset path noise do not rotate the version, while observable question order, asset order, question, answer, explanation or asset-byte changes do.
- Import validation excludes unresolved question visuals and incomplete tables before bundle creation; accepted tables receive a verified caption, and per-statement explanations survive import/provider loading.
- Desktop and mobile navigation expose the implemented Calendar, Live Teaching, Learn, Analytics, Skill Trainers, Interviews and other truthful local boundaries.
- The signed-in shell uses dedicated retained-reference SVGs for its Home, Calendar, Chat, Live Teaching, Learn, QBank, Analytics, Skill Trainers, Interviews, University Admissions and Community navigation marks; accessible names and route behavior remain intact.
- The signed-in header now uses a dedicated MedEntry wordmark and a non-interactive local avatar with verified dimensions; remaining font and collapsed-shell overlay differences stay open.
- Practice now uses the observed VR, DM, QR and SJT duration arrays and per-section rates. Its timed grid reflows 5/4/3/2 columns at the measured 1920/1440–1280/1024/≤768 viewports without document overflow.
- SJT untimed uses the observed five-question unit. The reference permits 1–7 units; the isolated local build honestly caps this at one unit because it contains five synthetic SJT fixtures.
- An invalid untimed unit value remains visible in the input, receives validation feedback and keeps Start disabled until the user enters a valid value; it is not silently clamped or replaced.
- The Practice setup rail exposes the current step semantically and enables only completed prior steps. A multi-attempt clear that partially fails removes successful deletions from local state, keeps only the failures in the dialog and can be retried safely.
- A delayed Practice start, Mock start or stale-Mock restart cannot navigate over a newer client route. If the cancelled action nevertheless succeeds on the server, the refreshed catalogue/History state reconciles the new attempt instead of losing it.
- A delayed stale-Practice clear likewise cannot replace History, and a successful cancelled clear removes the stale row from reconciled History state. Cancelled History delete, retry and restart operations preserve the newer route while reconciling their successful mutation into Practice or the correct Mock catalogue.
- Shared `refresh()` now rejects on Bootstrap failure. Practice still reconciles successful deletions locally after a partial batch clear, keeps only failed IDs in the dialog and reports both the delete and refresh failures before retry.
- App-state refreshes carry a generation guard. A deterministic regression captures an older History snapshot, completes a newer stale-Mock restart refresh, then releases the older response and verifies that it cannot overwrite the replacement attempt or restore the stale identity.
- Bootstrap category counts disable impossible category-specific sizes. Server and static adapters reject explicit counts they cannot fulfil, so category and Retry Incorrect pools can no longer silently shorten an attempt or timer.
- Timing choices expose programmatic selection, the timed/untimed tabs support the observed keyboard/ARIA contract, and server/static stale-bank guards reject incompatible attempts and stale rehearsal reuse.
- Mocks no longer render visible `.chart-empty` placeholder copy. Performance charts use an image role whose accessible label updates with the selected metric, scope and section.
- Development and preview bind only to loopback and no longer allow an external host exception. Public/tunnel destinations are forbidden for the import-capable app, and the API accepts only strict loopback `Host`, comma-separated `X-Forwarded-Host` and path/query/fragment-free `Origin` grammar.
- Attempt mutations accept only question IDs in the attempt's active section and only an in-range integer `currentIndex`. Retry correctness is derived from the submitted attempt's persisted historical review snapshot rather than the current bank.
- Only active attempts accept elapsed-time updates; submitted duration, score and submission timestamp stay immutable. Attempt creation rejects mismatched activity/definition/section/mode and malformed category/retry contracts.
- Lazy timed expiry records the deadline itself as `submittedAt`. Mock catalogue selection uses authoritative `submittedAt`, so later review metadata edits cannot make an older submission appear newest.
- Results permits retry for partial as well as incorrect/unanswered outcomes, a delayed retry cannot hijack a newer route, and fully correct Practice rows omit the dead History Retry action.
- Review filter, Report and notes panels close on Escape where applicable and restore focus to the initiating control; trigger-level Escape closes an open filter without moving focus away.
- Explicit retry question IDs are stable-deduplicated in first-seen order, so duplicate inputs cannot inflate the attempt, score denominator or review list. Submitted Bootstrap/History chronology is sorted by `submittedAt`, not mutable review metadata time.
- Full Mock elapsed time accumulates only active section intervals and excludes transition waiting. New attempts use timing version 1; legacy active timing is inferred from immutable fields rather than `updatedAt`, while legacy submitted Full results with unverifiable timing display an honest unavailable state.
- Vitest runs files serially so the process-heavy supervisor lifecycle checks cannot starve the exhaustive passage oracle. Practice Bootstrap assertions await their authoritative response, interaction-heavy timer workflows use scoped budgets, and Playwright retains one bounded retry for transient browser teardown stalls; the accepted clean run used no retry.
- Supervisor heartbeat, maximum-runtime, worker and regression watchdog sleeps are interruptible, preventing completed children from waiting out their remaining timeout during cleanup.

## Deployment and data state

- No commit, push, CI deployment or public deployment was performed.
- Zero real VR, DM or QR records were approved or imported. All committed tests use synthetic content.
- No official one-time mock attempt was consumed, and the Practice reference audit did not press Start or create an official practice attempt.
- Supplied credentials were not written to the repository.

## Remaining evidence limits

- Overall 1:1 parity remains incomplete: selected/corrected DM and SJT states, successful timeout/Quit/submit destinations, unobserved shortcuts and mock-only terminal variants still lack equivalent authorised same-state reference evidence.
- Timed/untimed Practice structure, values and six responsive states were measured live and pass locally, but only Category has a retained matching visual pair. The official Start transition and active-question result were not invoked.
- Official mock instructions, breaks and handoffs remain unverified; official attempts stay disabled.
- Several sidebar bodies and connected/account-specific services remain partial or unavailable. The observed Community shell and Chat body evidence justify only privacy-safe, non-transmitting local boundaries, not service parity.
- `mutationInitiatedAt` is a controlled-client assertion and can be forged by a hostile loopback caller. A server-authenticated sequencing mechanism is required if that adversarial case is in scope.
- Zero real question records are imported. DM/QR still require explicit human approval, VR remains structurally ineligible, and Phase 2 data is not part of this gate.
- The public repository still contains tracked legacy reference/diff/local PNGs with proprietary question material. No remote or history change was made without owner approval.
