# Continuous MedEntry replication instructions

These instructions apply to every contributor and agent working in this repository.

## Source of truth

- The authorised live MedEntry site is the visual and behavioural source of truth.
- Do not invent UCAT behaviour. Mark unobserved states as `unverified` and inspect them before implementation.
- Do not consume one-time official mock attempts. Use existing completed attempts and review pages unless the user explicitly approves otherwise.
- No replica login page is required. Preserve the MedEntry branding and signed-in application shell.

## Data safety and staged question integration

- Treat every user question database, export and image directory as read-only source material. Never alter, rename, move or delete a source record or asset.
- Only records explicitly marked complete and validated may be imported, and only for VR, DM and QR. Exclude incomplete, invalid or ambiguous records with a recorded reason; exclusion must never mutate the source.
- Imported proprietary question content, answers, explanations and images must remain in ignored local output and must never be committed, pushed, logged in reports or included in a public deployment.
- Isolated synthetic fixtures remain the only data used by committed automated tests. Import validation tests use generated non-proprietary samples.
- Keep UI/question-engine code separate from data adapters so local imported banks can be enabled without rewriting the application.
- Never fabricate official scores, percentiles, cohort analytics or timing data. Show an honest unavailable state.

## Resume protocol

At the beginning of every work session:

1. Read this file completely.
2. Run `./status.sh` and `git status --short`; preserve unrelated/user changes.
3. Read `PROGRESS.md`, `BUG_QUEUE.json`, `REFERENCE_INVENTORY.md`, `PARITY_MATRIX.json`, and `TEST_RESULTS.md`.
4. Read the relevant role checkpoint under `orchestration/checkpoints/` when operating as a worker.
5. Select the highest-priority unresolved bug with sufficient reference evidence.
6. Continue implementation immediately; do not repeat completed audits.

`./run.sh` is the canonical persistent entry point. It resumes saved Codex worker sessions when available and starts a bounded new session only when a role has no saved session.

## Engineering loop

For each screen or interaction:

1. Inspect the matching live state at the same CSS viewport and zoom.
2. Record dimensions, typography, colours, controls, transitions and resulting state.
3. Inspect the local equivalent and identify concrete differences.
4. Implement a targeted correction.
5. Exercise the state in a real browser without relying only on source inspection.
6. Add or update automated functional and responsive assertions.
7. Workers run their relevant focused tests. The sequential integrator runs `npm run test:regression` before accepting a cycle.
8. Update the persistent inventory, parity matrix, bug queue, progress and test results.
9. Save a checkpoint and regression evidence. Do not push or deploy unless the user gives a new explicit instruction to do so.
10. Continue with the next unresolved item.

## Parallel ownership

- The supervisor may run at most six workers concurrently from these rotating roles: `reference`, `practice`, `questions`, `review`, `mocks`, `qa`, `question_data`, and `sidebar`.
- Ownership is defined in `orchestration/roles/*.md`. Never edit a path owned by another role.
- Role-specific CSS belongs in `src/styles/<role>.css`; do not concurrently edit the shared legacy `src/styles.css`.
- Role-specific browser tests belong in `tests/e2e/<role>.spec.ts`; workers do not concurrently edit `tests/e2e/qbank.spec.ts`.
- Reference inspection and QA are read-only for implementation code and may only write their assigned reports/checkpoints.
- Workers do not commit, push, deploy, modify root queues, or launch the complete regression gate.
- Workers may author and list focused browser tests but do not execute Playwright; the integrator owns the shared ports and isolated E2E database.
- The sequential integrator reviews all worker diffs, owns shared files and persistent root trackers, runs regression, and may reject or revert an unsafe worker change.

## Autonomous execution safeguards

- `run.sh` enforces configurable cycle, wall-clock, worker, retry and agent-run limits. Do not bypass them from a worker prompt.
- Use `workspace-write` sandboxing and `never` approval mode for unattended workers. Never use `--dangerously-bypass-approvals-and-sandbox`.
- Treat HTTP 429/rate-limit responses as a bounded retry with backoff. Stop after the configured retry limit.
- Trusted runtime state, logs, PIDs, validated reports and resumable session IDs live under the private per-repository directory printed by `./status.sh`, outside the worker-writable project. Project-root `.orchestrator/` files are legacy/untrusted and must never authorize a report, session, bundle or process action. Never place credentials in either location.
- `stop.sh` is the graceful stop path. It must terminate only PIDs recorded for this repository.
- Never expose credentials in prompts, logs, reports, commits or screenshots.
- Question-data workers may inspect authorised source banks read-only and create ignored local imports under the documented adapter boundary. Every other worker uses isolated fixture/test data only and must not inspect, read, enumerate or modify `data/imported/`.
- Never consume additional official one-time mock attempts.
- Never push or deploy from the autonomous loop.

## Verification rules

- Compare actual rendered pages, not only DOM/source code.
- Use matching viewport, route, data state and interaction state for visual comparisons.
- Verify initial, intermediate and final states, including reload and dynamic resize.
- A decorative or dead control is a bug unless the reference control is also unavailable.
- Preserve evidence under `evaluation/`; do not claim old screenshots represent a newer implementation.
- New authorised reference screenshots containing proprietary content must stay in ignored local evidence storage. Do not add them to Git; the already-tracked legacy PNGs are a documented privacy blocker pending an owner-approved recovery/removal plan.
- `matched` requires observed reference evidence plus local functional and visual verification.
- `partial`, `blocked` and `unverified` must include the exact missing evidence or dependency.

## Commands

- Focused browser test: `npx playwright test -g "<test name>"`
- Complete gate: `npm run test:all`
- Functional plus visual regression: `npm run test:regression`
- Visual comparison only: `npm run visual:compare`
- Start/resume autonomous loop: `./run.sh`
- Graceful stop: `./stop.sh`
- Read-only status: `./status.sh`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Unit tests: `npm test`
- Production build: `npm run build`

Use `apply_patch` for edits. Do not use destructive Git commands or overwrite user work.
