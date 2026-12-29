# Autonomous supervisor cycle 1 failure audit

Audited: 28 Dec 2026, after the first six-worker live supervisor cycle stopped.

## Verdict

Cycle 1 is **failed infrastructure evidence**, not a development or QA cycle. All six worker roles and the sequential integrator were blocked before repository inspection by a nested sandbox initialisation failure. The supervisor then ran only the early stages of its regression command and failed before server Playwright because the owned preview still occupied its ports. No parity item may be promoted from this cycle.

The previously settled local gate remains separate evidence: 99 unit tests, 122 server-browser workflows, three static-preview workflows and three named visual comparisons had passed before this autonomous run. Cycle 1 did not reproduce that gate.

## Findings

| Severity | Finding | Evidence | Required correction |
| --- | --- | --- | --- |
| P0 | Every worker was prevented from using local tools by nested sandboxing. | The `reference`, `practice`, `questions`, `review`, `mocks` and `qa` reports all have `status: blocked`, zero changed files and the same pre-execution `sandbox_apply: Operation not permitted` failure. The integrator encountered the same failure. | Retain one effective, tested sandbox boundary. A worker must be able to read the permitted repository and write only its owned paths while the native role profile continues to deny non-question roles all access to the private import root and gives the question-data role read-only access. Never use the unsafe approval-and-sandbox bypass flag. |
| P0 | A `blocked` structured report was treated as a successful role run. | Six blocked worker reports did not trigger role retry and the supervisor advanced to integration/regression. The cycle recorded seven agent runs rather than retrying the infrastructure failure. | Treat `blocked` and `failed` as non-success for cycle acceptance. Infrastructure blocks should enter the configured bounded retry/backoff path; an exhausted blocked role must fail the cycle and remain unresolved. |
| P0 | Owned preview processes survived the supervisor's preview stop and blocked regression. | Typecheck, lint, 99 unit tests and the production build completed, then Playwright stopped immediately because the API health URL on port 4173 was already in use. The preview log shows the supervisor-owned API and Vite listeners had been started. | Preview teardown must terminate the complete owned process tree, wait for both 4173 and 5173 to be free, and fail with exact ownership evidence if they do not clear. It must never terminate an unverified foreign listener. Regression must start with clean ports, and the next cycle must be able to start a fresh preview. |
| P1 | The integrator's structured identity was invalid. | Its report used role `assistant`, while the supervisor expected `integrator`; it also remained blocked before integration. | The integrator prompt/schema validation must require the exact `integrator` role, and an identity mismatch must fail before its report can authorise integration. |
| P1 | The persisted terminal error obscured the first actionable regression failure. | Final state reported `localhost preview did not become healthy`; the regression log's concrete failure was the already-occupied API health URL after teardown. | Preserve the first causal error and add later cleanup/restart failures as separate context rather than replacing it with a generic health message. |

## Ownership and repository impact

- The cycle ownership check recorded no changed paths and no ownership violations.
- Every worker and integrator report declared an empty `filesChanged` array.
- Current repository changes predate the failed workers or belong to the subsequent supervised repair; cycle 1 itself produced no application, test, tracker or checkpoint changes.
- Seven syntactically valid resumable session IDs were saved, but all represent blocked turns. They may be resumed only after the execution boundary is repaired; their prior reports are not completion evidence.
- At audit time no listener remained on 4173, 5173 or 5190, and no autonomous supervisor or worker process remained active.

## Privacy and external-action audit

- The private runtime root is owner-only (`0700`). Its logs/reports subdirectories are reachable only through that protected parent.
- A non-revealing scan found no configured credential-domain or password-assignment pattern in the private runtime or repository.
- Private-import path references appeared only in generated safety prompts/profiles. No synthetic question identifiers or question-source payloads appeared in runtime reports/logs, and Git tracks no file below `data/imported/`.
- The existing 18 tracked PNGs remain the previously documented public-repository privacy blocker; this failed cycle neither added nor removed them.
- No real question was imported, no official mock was started or consumed, no live reference action was performed, and no commit, push or deployment occurred.

## Regression truth

The cycle's `npm run test:regression` result is **failed**:

1. TypeScript passed.
2. ESLint passed.
3. Unit tests passed 99/99 across eight files.
4. The production build passed.
5. Server Playwright did not start because the supervisor-owned API listener still occupied port 4173.
6. Static-preview and visual comparison stages did not run.

The partial command must not replace the earlier complete 99/122/3/3 checkpoint.

## Repair acceptance criteria

1. A real non-question worker can complete the resume protocol and an owned checkpoint write inside the effective role sandbox, while an end-to-end canary proves it cannot read, enumerate, copy or modify the private import root.
2. A real question-data worker can read an authorised private canary but cannot modify, replace or create anything under the private import root.
3. `blocked` and `failed` reports trigger bounded failure/retry semantics and can never count as successful workers.
4. The integrator produces role `integrator`; any other role value is rejected.
5. Stopping the owned preview clears both project listeners before regression, without touching a mismatched or foreign process. A fresh preview then starts successfully for the following cycle.
6. One bounded live cycle completes workers, ownership validation, integration and the entire regression gate; `status.sh` preserves the exact causal error if any stage fails.
7. The repair does not weaken credential, private-bank, official-mock, push or deployment safeguards.
