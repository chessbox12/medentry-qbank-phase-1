# Independent QA — shell, Full rehearsal, Practice and Results/Review

Date: 28 Dec 2026

## Scope and boundary

This pass independently reviewed the current shell-transition work, the isolated Full Mock rehearsal handoff, and the settled Practice and Results/Review changes. It inspected only tracked implementation and synthetic-test paths. It did not open the live reference, read a private question bank, start an official mock, send a connected-service action, commit, push or deploy.

## Verification observed

- TypeScript, focused ESLint across all four lanes, and `git diff --check` pass on the settled shared tree.
- Shell/sidebar focused browser suite passes 26/26, including the 256→64 transition, disclosure state, reduced motion, mobile body-scroll lock and route/Back closure.
- The new isolated Full Mock handoff workflow passes after replacing an invalid section-name text assertion with the rendered `.question-layout.question-dm` state. The browser-visible DM renderer and API state both establish that the transition advanced exactly once; the complete Questions lane passes 17/17.
- Results/Review focused browser suite passes 16/16 and score-integrity unit coverage passes 6/6. The added workflow verifies measured completed-Review answer badges and unanswered five-statement DM behavior responsively.
- Practice passes 15/15 focused workflows after adding delayed-Bootstrap/direct-Time coverage.
- The orchestrator-security suite passes 14/14. No ignored import path, environment/credential file or secret-like path appears in `git status`.
- The final canonical sequential gate passes typecheck, ESLint, 105/105 unit tests across nine files, production build, 124/124 server-browser workflows, 3/3 built static-preview workflows and 3/3 named visual comparisons. The clean server-browser run used none of its single bounded retry. Focused suites are Practice 15/15, Questions 17/17, Results/Review 16/16, Mocks/History 17/17, Sidebar 26/26, attempt integrity 14/14, QBank 11/11, independent QA 8/8 and orchestration security/lifecycle 14/14.
- The final visual metrics are Attempt Details 5.92 mean / 10.71% changed, Answer Review 16.32 / 12.58%, and Practice Category 3.71 / 7.93%; all remain within their manifest thresholds and apply only to those named pairs.

## Findings

### No newly confirmed product blocker

The settled changes have no confirmed P0/P1 implementation defect from this review.

- Shell motion is bounded, disabled under `prefers-reduced-motion`, preserves one accessible MedEntry lockup and closes the mobile menu on route and breakpoint changes. Body overflow is restored in effect cleanup.
- Practice now waits for authoritative Bootstrap metadata before validating a direct Time route, does not treat an empty category list as a completed setup, clears stale action errors on configuration edits and prevents conflicting Start-time edits.
- Results and Review now expose retryable initial-load failures, fail closed for malformed date/timing data, and preserve route-generation guards. Automatic reviewed-state failures retry only after the user leaves and returns; the guard prevents a retry loop.
- Server and static adapters now share renderer-aware response validation. Impossible option IDs and malformed statement maps fail atomically, while valid partial five-statement DM progress remains supported.
- History remains usable when submitted/updated timestamps are malformed, renders an explicit unavailable date and excludes those rows from date-range matches.
- Test orchestration is deterministic under load: Vitest files run serially, delayed Bootstrap checks await their authoritative response, and supervisor watchdog sleeps can be interrupted during cleanup instead of retaining their timeout child.
- Full rehearsal section submission and section start are single-flight. The transition survives reload and a catalogue round trip, focuses the only forward action, remains contained through 320 px, locks completed sections and reaches a single immutable final result.

### Reference-evidence limits — not product regressions

1. **Exact shell font remains blocked.** Live computed metrics identify Museo Sans and its sizes, but no licensed local font asset or authorised Adobe kit/domain use is available. The implementation correctly avoids copying the reference font binary.
2. **Official Full Mock handoff remains unverified.** The current transition is explicitly marked as an isolated rehearsal and must not be promoted to reference parity. Official instructions, breaks and terminal screens still require safe same-state evidence without consuming a one-time attempt.
3. **Selected/corrected DM and SJT states remain unpaired.** Functional local coverage cannot establish 1:1 visual parity without matched authorised reference states.
4. **Practice Start and timeout action destinations remain evidence-limited.** The local state machine is tested, but the successful reference destinations were deliberately not invoked.
5. **The existing public-evidence blocker is unchanged.** The documented 18 tracked proprietary PNGs require an owner-approved visibility/evidence relocation/history plan; this QA pass made no remote or history change.

## Concurrency note

Two transient parse/type errors were observed while the Practice and Results workers were in the middle of patches. Both disappeared at their declared safe boundaries, and the settled shared tree passed the complete sequential regression only after every worker stopped writing. They were shared-worktree timing artifacts, not retained product defects.

## Safety conclusion

- No real VR, DM or QR record was imported or modified.
- No official mock attempt or reference mutation was performed.
- No credentials or personal live-site values were added to the repository or this report.
- No commit, push, public preview or production deployment was performed.
- The implementation remains an incomplete replica until the evidence limits above are resolved; passing local gates must not be reported as overall 1:1 parity.
