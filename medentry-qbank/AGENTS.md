# Continuous MedEntry replication instructions

These instructions apply to every contributor and agent working in this repository.

## Source of truth

- The authorised live MedEntry site is the visual and behavioural source of truth.
- Do not invent UCAT behaviour. Mark unobserved states as `unverified` and inspect them before implementation.
- Do not consume one-time official mock attempts. Use existing completed attempts and review pages unless the user explicitly approves otherwise.
- No replica login page is required. Preserve the MedEntry branding and signed-in application shell.

## Data safety and Phase 1 scope

- Do not open, import, transform, replace or modify the user's existing question databases.
- The repository's isolated Phase 1 fixtures and test SQLite files are the only question data authorised for local tests.
- Keep UI/question-engine code separate from data adapters so Phase 2 data can be imported without rewriting the application.
- Never fabricate official scores, percentiles, cohort analytics or timing data. Show an honest unavailable state.

## Resume protocol

At the beginning of every work session:

1. Read this file completely.
2. Run `git status --short` and preserve unrelated/user changes.
3. Read `PROGRESS.md`, `BUG_QUEUE.json`, `REFERENCE_INVENTORY.md`, `PARITY_MATRIX.json`, and `TEST_RESULTS.md`.
4. Select the highest-priority unresolved bug with sufficient reference evidence.
5. Continue implementation immediately; do not repeat the full repository audit.

## Engineering loop

For each screen or interaction:

1. Inspect the matching live state at the same CSS viewport and zoom.
2. Record dimensions, typography, colours, controls, transitions and resulting state.
3. Inspect the local equivalent and identify concrete differences.
4. Implement a targeted correction.
5. Exercise the state in a real browser without relying only on source inspection.
6. Add or update automated functional and responsive assertions.
7. Run the relevant focused test, then `npm run test:all` before integration.
8. Update the persistent inventory, parity matrix, bug queue, progress and test results.
9. Commit, push and verify the permanent GitHub Pages deployment.
10. Continue with the next unresolved item.

## Parallel ownership

- Assign agents non-overlapping modules or evidence files.
- Reference-inspection and QA agents should not edit implementation files unless explicitly assigned ownership.
- Avoid concurrent edits to the same persistent root file.
- The primary agent reviews and integrates all work and owns regression/deployment.

## Verification rules

- Compare actual rendered pages, not only DOM/source code.
- Use matching viewport, route, data state and interaction state for visual comparisons.
- Verify initial, intermediate and final states, including reload and dynamic resize.
- A decorative or dead control is a bug unless the reference control is also unavailable.
- Preserve evidence under `evaluation/`; do not claim old screenshots represent a newer implementation.
- `matched` requires observed reference evidence plus local functional and visual verification.
- `partial`, `blocked` and `unverified` must include the exact missing evidence or dependency.

## Commands

- Focused browser test: `npx playwright test -g "<test name>"`
- Complete gate: `npm run test:all`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Unit tests: `npm test`
- Production build: `npm run build`

Use `apply_patch` for edits. Do not use destructive Git commands or overwrite user work.
