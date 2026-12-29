# Independent QA — current integration cycle

Updated: 27 Dec 2026

Scope: read-only review of the integrated Practice exact-count contract, timed-Practice expiry boundary, static/server adapter parity, Results/Review truth handling, responsive question changes, sidebar catalogue semantics, and repository/data safety. QA modified no product or test file.

## Prioritised findings

### Resolved during audit — pre-deadline user mutations retain their interaction time while queued

Status: **fixed by the integrator and focused browser-tested**.

Before the fix, `Exam.enqueueSave` stored an unstamped payload and called `api.save` only when the previous queued operation completed. `serverApi.save` added `mutationInitiatedAt: Date.now()` at that later call. Therefore this sequence was possible:

1. the first PATCH is delayed;
2. the learner changes another answer, flag or question before the deadline, placing it behind the first PATCH;
3. the deadline passes;
4. the first PATCH completes and the second call to `api.save` is finally made;
5. the second mutation is stamped after the deadline and rejected as post-expiry, despite the user initiating it before expiry.

The integrator now captures `mutationInitiatedAt` in `enqueueSave` before chaining. The expiry browser workflow delays the first answer PATCH, queues a flag before forced expiry, advances client time beyond the deadline, releases the first PATCH, then verifies both answer and flag survive the switch-to-untimed decision and reload. The focused workflow passed.

### Resolved during audit — static expiry submission shares the server's identical-index no-op

Status: **fixed and passed the built production-preview gate**.

The server permits the final unchanged `currentIndex` snapshot issued by `completeSection` after timed-Practice expiry without changing `updatedAt`. The initially audited `demoApi` guard treated every supplied `currentIndex`, including the unchanged one, as an expired mutation requiring a pre-deadline timestamp. The static UI's **Submit for grading** path calls that snapshot before `submit`, so it could fail at the adapter boundary.

The static worker aligned the guard with the server no-op. The production-preview suite passed 3/3, covering expiry-modal/overtime persistence across reload, switch-to-untimed persistence, submit-for-grading through Results, and durable History. QA's focused demo/selection unit run also passed 18/18.

### Resolved during audit — score truth is shared across Results, History and Mocks

Status: **fixed; typecheck, focused lint and 5/5 shared-validator unit tests passed**.

Before the fix, Results rejected several internally impossible aggregates but did not reconcile them with the persisted review, while History and Mocks validated only the numeric earned/possible range. A malformed record could therefore show `Unavailable` in Results but a numeric score and Retry elsewhere, or place a plausible grade beside contradictory question outcomes.

The integrator introduced one shared validator and all three surfaces now pass their available attempt evidence into it. History and Mocks validate question IDs, per-section possible totals, response membership and answered/unanswered structure in addition to score aggregates. Results also reconciles earned value, every outcome count and per-section values against its immutable submitted review snapshot. Impossible aggregates and mismatched snapshots are covered by the shared unit suite; existing hostile browser cases continue to exercise unavailable UI and suppressed Retry/derived metrics. The sequential browser gate remains the final integration check.

### P2 — `mutationInitiatedAt` is a client assertion, not an authoritative trust boundary

Status: **integrity limitation, not a newly exposed remote security boundary**.

After expiry, both adapters accept an answer/flag/index mutation when the client supplies any safe integer between the attempt start and deadline. A caller can forge that earlier timestamp after expiry. Loopback-only service exposure limits the threat, and the browser client needs some way to preserve genuinely queued work, but the field must not be described as server-authoritative.

If hostile local clients are in scope, replace it with a server-issued, bounded one-time sequencing mechanism or accept only requests received before the deadline. Otherwise document the controlled-client trust assumption and keep direct API tests from implying proof that initiation time is independently authenticated.

## Verified corrections in the audited tree

- Practice receives exact reachable private-VR passage counts and ordered whole-passage unit totals; impossible timed counts are disabled and the API still rejects a non-composable count.
- Passage helpers now deduplicate repeated section IDs, reject overlapping/malformed groups, retain deterministic source order, and pass a brute-force exact-selection oracle over 1,365 small group-size combinations.
- Zero is no longer treated as a supported timed question count, and the first valid duration is restored when category scope changes from an unsupported category to a supported pool.
- Review rapid bookmark writes carry successive desired states through the serialized queue and roll back only the latest failed intent.
- Learn, Skill Trainers and Interviews catalogue entries are semantic non-interactive articles rather than disabled fake controls.
- Active-question CSS/test coverage now includes no-refresh containment at 1920, 1440, 1280, 1024, 768, 600 and 390 pixels, including Calculator and Navigator bounds and reduced motion.
- The server preserves the new private `practiceSelection` metadata while applying the timed-Practice mutation boundary.
- The new Community boundary uses synthetic placeholders only, exposes no connected page action, and copies no reference names, posts, counts, media, profiles or conversation history.

## Evidence and integration gaps (not verified product defects)

- Private VR selection is covered by pure helper tests and mocked client Bootstrap metadata. There is not yet a synthetic end-to-end server boot using a sealed private bundle that proves provider loading, real Bootstrap metadata and exact attempt creation together.
- The observed reference establishes the timeout modal and overtime state, but the successful live reference destinations for **Switch to untimed mode** and **Submit for grading** were intentionally not invoked. Local behavior remains locally verified, not 1:1 accepted for those destinations.
- Selected/corrected DM and single-choice states, SJT rendering, official mock handoffs, and multiple sidebar bodies still lack same-state authorised visual evidence. Smooth-transition assertions are local evidence only.
- Timed and untimed Practice have measured geometry, but only the retained Category pair currently supports a named matching-state visual comparison.

## Data, credential and external-action audit

- No supplied email/password string was found in tracked or ordinary untracked project files outside the ignored private-data boundary.
- Git tracks no `data/**` question bundle; the only fixture change adds two explicitly labelled temporary, image-free SJT fixtures.
- The current HEAD remains `1359db7`; no commit, push or deployment occurred in this cycle.
- Official definitions remain unavailable and the enabled definitions are labelled rehearsals. No evidence of an official one-time mock attempt being consumed was found.
- The pre-existing public-repository blocker remains: 18 tracked reference/diff/local PNGs contain proprietary visual evidence. This audit made no remote, visibility or history change.

## QA checks

- `./status.sh` and `git status --short` — inspected; branch/HEAD unchanged and worktree intentionally dirty.
- Credential scan across tracked and ordinary untracked project files, excluding the ignored private-data boundary — no supplied credential match.
- `npm test -- --run tests/unit/demo-api-integrity.test.ts tests/unit/practice-selection.test.ts` — 18/18 passed.
- `npm run typecheck` — passed after the shared score validator was integrated.
- `npm test -- --run tests/unit/score-integrity.test.ts` — 5/5 passed.
- Focused score-integrity ESLint and repository `git diff --check` — passed.
- Static production-preview result supplied by the owning worker — 3/3 passed.
- Queued pre-expiry browser race result supplied by the sequential integrator — passed.

QA did not start a second Playwright server or touch the live reference while the integrator owned shared browser ports and reference state.

## QA gate recommendation

Do not call the cycle settled until:

1. the sequential full regression and three named visual comparisons pass after all parallel workers stop editing;
2. the client-asserted expiry timestamp is either documented as a controlled-client trust assumption or replaced if hostile loopback clients are in scope.

