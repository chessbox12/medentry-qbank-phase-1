# Mocks and History phase 2 checkpoint

Updated: 27 Dec 2026 10:42 KST

## Scope and safety

- Audited the local synthetic Mocks and History paths only: `src/pages/Mocks.tsx`, `src/pages/History.tsx`, `src/styles/mocks.css`, and `tests/e2e/mocks.spec.ts`.
- Did not inspect or launch an official mock, consume a one-time attempt, open a user question bank, run Playwright, deploy, or alter a root tracker.
- Preserved the existing unavailable official catalogue shells and immutable submitted-result boundary.

## Evidenced corrections

- Added synchronous single-flight guards around Mock start/restart and History delete/retry/restart. React's rendered `disabled` state alone did not prevent two programmatic or same-tick activations from issuing duplicate requests.
- Guarded post-request state updates and navigation after unmount.
- Made partial stale-restart failure recoverable. Once deletion succeeds, the dead attempt identity is hidden locally; if replacement creation fails, a fresh `ATTEMPT`/`RETRY` action remains instead of a permanently broken `RESTART` that targets a 404 ID.
- A successfully created attempt now remains navigable even if the following Bootstrap refresh fails. A successfully cleared History row is removed locally even if History refresh fails.
- History deletion now focuses `CANCEL` when opened, contains Tab/Shift+Tab, closes on Escape, restores the delete trigger on cancellation, and keeps the modal usable after an API failure.
- Action errors clear when activity/view/filter state changes. Conflicting row actions are disabled while a mutation is active.
- Preserved active and completed attempts independently, including stale-active plus submitted coexistence, submitted review immutability, Subtest retry definition identity, Full attempt section filtering, and question-level filtering.
- Added a role-owned intermediate responsive breakpoint. From 769 through 1023 px the permanent desktop sidebar leaves too little content width for the two-column History grid, 226 px Mock rail, chart axis, rows, and VUE actions. Those owned layouts now collapse/reflow while 1024 px and wider retains the desktop arrangement.

## Focused browser coverage authored (not executed by this worker)

`tests/e2e/mocks.spec.ts` now discovers five serial, synthetic-only workflows:

1. Catalogue geometry, filters, unavailable official controls, instructions focus containment, performance controls, and 1440/900/768/390 responsive states.
2. Active/submitted coexistence, immutable submitted Subtest/Full results, definition-preserving retry, Full section filtering, and Results/Review routes.
3. Practice History activity/view/filter/date behavior, live 1440/1024/900/768/390 resize, deletion focus/Escape/Tab behavior, delete failure recovery, duplicate-clear and duplicate-retry suppression, and attempt identity.
4. Stale restart, Continue-filter exclusion, submitted review/retry coexistence, duplicate restart suppression, and bank-version identity.
5. Stale deletion followed by replacement failure, dead-identity removal, unlocked recovery action, and successful subsequent start.

## Verification completed

- `npm run typecheck` — passed.
- `npm run lint` — passed.
- `npm test -- --run` — passed: 3 files, 25 tests.
- `npm run build` — passed: 2,268 modules transformed.
- Focused Playwright discovery — passed: 5 tests in `tests/e2e/mocks.spec.ts`.
- Owned tracked-path `git diff --check` — passed.

## Integrator handoff

Run the browser suite only from the sequential integrator that owns the shared E2E server/database:

```sh
npx playwright test tests/e2e/mocks.spec.ts --project=desktop-chrome --reporter=line --output=test-results/mocks-phase-2 --trace=off
```

Do not advance official visual parity from this checkpoint. Official instructions, transitions, cohort analytics, and completed official flows remain blocked on authorised non-consuming reference evidence.
