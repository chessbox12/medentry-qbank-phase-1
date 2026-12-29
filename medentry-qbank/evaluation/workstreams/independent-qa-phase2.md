# Independent QA — phase 2 integration preflight

Updated: 27 Dec 2026

## Verdict

The worktree is ready for the integrator to execute Playwright after the in-flight private-media immutability patch settles. No deterministic compile, route-wiring or test-discovery failure remains in the audited snapshot. This is **not** acceptance, release or deployment readiness: the 59 server browser workflows, one static workflow and visual comparison have not been executed against the final combined tree, several parity requirements remain explicitly partial/unverified, and the known public-repository evidence exposure is still a P0 blocker.

This audit was read-only except for this report and its checkpoint. It did not open the live account, run Playwright, mutate the test database, edit implementation/tests/root trackers, consume a mock, push or deploy.

## Preflight evidence

| Check | Result |
| --- | --- |
| `npm run typecheck` | passed |
| `npm run lint` | passed |
| `npm test -- --run` | passed: 25 tests in 3 files |
| `npm run build` | passed |
| server Playwright discovery | passed: 59 tests in 7 files |
| static Playwright discovery | passed: 1 test in 1 file |
| `bash -n run.sh stop.sh status.sh` | passed |
| tracker/manifest/schema JSON parse | passed |
| `git diff --check` | passed |

The current application route table includes all twelve implemented evidence-bounded sidebar destinations: Calendar, Chat, four Live Teaching states, Learn, two Analytics states, Skill Trainers, Interviews and Community. Their `SidebarPage` discriminants resolve, the implemented desktop groups can collapse while selected, and the visible mobile menu now exposes the observed non-QBank destinations rather than only QBank.

## Findings

### P0 — public push/deployment remains blocked by retained proprietary evidence

`P0-SEC-001` remains genuine. Static inspection found 18 tracked PNGs under `evaluation/reference`, `evaluation/local` and `evaluation/diffs`, including the already-documented proprietary evidence. This audit found no supplied credential in reachable Git history, no tracked `data/imported` or imported-media path, and no credential/source-capture marker in the current `dist`, but those positive checks do not make the public repository safe for another push. Repository visibility/evidence relocation/history cleanup still requires the owner's explicit destructive/external decision.

### P1 — final browser and visual gates are still absent

The final combined browser suite has only been discovered, not executed. `TEST_RESULTS.md` still records the earlier listener-blocked run, and `P1-VIS-001` already acknowledges stale Results/Review captures. Therefore none of the newly integrated Mocks, History, Questions, Review, Analytics, Live Teaching, Interviews or mobile-shell workflows is independently accepted by this audit. The integrator must run server E2E, static E2E and visual comparison sequentially and return every failure to the queue.

### P1 — submitted imported media was not immutable across bank updates

At the audited snapshot, a submitted attempt stored a logical asset path in `review_json`, but the asset endpoint resolved the current file under `data/imported/assets`. The importer named media from `sourceRef` plus index rather than a byte/content digest. Re-importing the same source reference could therefore overwrite or remove the file used by an immutable historical Review. Zero real records are currently enabled, so no present private record was exposed; this is an acceptance blocker before real imported media. The parent assigned an immediate content-addressed/per-asset-digest correction. Re-run provider/import units and build after that patch lands.

### P1 — persistent trackers materially lag the current tree

The root trackers cannot be used as the final handoff until refreshed from the actual final gate:

- `TEST_RESULTS.md` says 19 browser tests and 2 unit tests; discovery/unit execution now report 59 and 25.
- `PROGRESS.md` says 38 browser workflows, 23 unit tests and five non-QBank routes; the current tree has 59, 25 and twelve implemented sidebar routes.
- `BUG_QUEUE.json` and `PARITY_MATRIX.json` still describe six focused Questions workflows although `questions.spec.ts` discovers nine, and the sidebar queue text still describes the earlier five-route state.
- `PARITY_MATRIX.json` lists `/api/imported-assets/:section/:file` as a route, while client-visible media is now attempt-scoped at `/api/attempts/:attemptId/imported-assets/:role/:section/:file`.
- `REFERENCE_INVENTORY.md` does not yet index the integrated Analytics, Live Teaching and Interviews states at the same level as the implementation/tests.

These are evidence/status contradictions, not proof of a rendering defect. Update them only after the final test outcomes are known.

### P2 — static deployment coverage is intentionally narrow

The static suite discovers only the Phase 1 Practice workflow. It does not exercise the newly added sidebar destinations, Mocks/History or Review in the demo adapter. This is not a production blocker because public deployment and real-bank static delivery are prohibited, but it prevents treating the one static test as whole-site deployment evidence.

### Evidence limits that must remain open

The implementation still correctly carries partial/unverified statuses for selected/corrected live question states, shared answer-bank semantics, SJT parity, exact final-question/submission transitions, official mock instructions and handoffs, paired timed/untimed Practice visuals, Results/Review screenshot freshness and exact same-state visuals for newer sidebar pages. Compilation or local interaction coverage must not promote those items to matched.

## Integration catches resolved during this audit

The audit identified and the parent corrected four deterministic integration issues before handoff: missing Live Teaching route/navigation wiring, non-QBank destinations being inaccessible from the mobile menu, selected Analytics/Live Teaching groups being impossible to collapse, and an Interviews test whose broad `trial` selector matched the shell toggle. The Practice clear/restart confirmation also gained a name, Escape handling, focus containment and restoration after its verified-dialog claim was challenged.

## Integrator gate

After the private-media patch is stable, run the final sequence without weakening assertions:

1. Re-run typecheck, lint, unit tests and build.
2. Run all 59 server Playwright workflows once with the isolated test database.
3. Run the one static preview workflow.
4. Regenerate only authorised matching-state screenshots, then run visual comparison.
5. Update root trackers from those results and keep unmatched states partial/unverified.

Until that succeeds, the correct status is: **ready for integrator Playwright; not ready for parity acceptance, public push or deployment**.
