# Autonomous supervisor cycle test review

Updated: 28 Dec 2026

## Scope and evidence

This is an independent adversarial review of `run.sh`, `stop.sh`, `status.sh`, `scripts/orchestrator-runtime.sh`, `orchestration/report.schema.json`, the integrator role prompt, and `tests/unit/orchestrator-security.test.ts`. It makes no product-code or parity claim and does not inspect any private question content.

The failed private cycle-one reports establish three reproduced lifecycle failures:

1. Every worker and the integrator reached the outer native role sandbox, then the Codex CLI attempted to apply a second workspace sandbox and exited with `sandbox_apply: Operation not permitted` before repository inspection.
2. Regression began after the owned preview was stopped, but its descendants still held ports 4173/5173, so Playwright refused to start. The next-cycle preview health check then failed as well.
3. The integrator returned `role: assistant`; the supervisor correctly rejected that report against the expected `integrator` role, but still proceeded to regression.

No assertion below should be satisfied by weakening the outer macOS role sandbox, making the private import root writable, trusting project-root runtime files, using `--dangerously-bypass-approvals-and-sandbox`, or skipping process-identity checks.

## Existing coverage that should remain

| Boundary | Existing evidence | Assessment |
| --- | --- | --- |
| Trusted runtime path | Rejects project-local runtime roots, symlinked runtime bases and planted runtime file links | strong |
| Configuration | Parses only allowlisted typed `KEY=value` data without executing it | strong |
| Private import isolation | Native sandbox canary proves non-question roles cannot read/list/write and question-data can read but cannot write/move/create | strong, but does not launch the real Codex command path |
| Ownership | Excludes `data/imported` from shared hashes and rejects reported writes outside role ownership | strong |
| Process identity | Fingerprints start identity and working directory; status and stop reject mismatches | strong |
| Stop safety | Refuses stale/reused/non-supervisor targets and stops only the exact repository-fingerprinted process | strong |
| Dry orchestration | A one-cycle dry run checks role rotation and preserves private manifest metadata | incomplete because dry mode bypasses Codex launch, preview teardown, report generation and regression |

## Required repair tests

### P0 — real launch path without nested sandbox failure

Add a fake-Codex integration harness that runs the non-dry supervisor through the same outer `/usr/bin/sandbox-exec` launch path while replacing only the `codex` binary through an isolated temporary `PATH`. The fake executable should parse stdin, create the requested structured report, and emit a valid `thread.started` record.

Assertions:

- The command reaches the fake executable under the native role profile; it must not fail at sandbox initialization.
- The launch retains `--ask-for-approval never` and never uses `--dangerously-bypass-approvals-and-sandbox`.
- If the internal Codex sandbox is disabled solely to avoid unsupported nested macOS sandboxing, source and runtime assertions must prove that `/usr/bin/sandbox-exec -f <role-profile>` still wraps every worker and integrator.
- A non-question fake worker cannot read, list or write its private-root canary.
- A question-data fake worker can read the canary but cannot change it, create a sibling or replace/move the import root.
- Both attempts can still write only their permitted repository/checkpoint/report paths.
- The six real private manifest stat tuples remain unchanged before and after the harness.

This must be an execution test, not only a string check for sandbox flags. The current canary test proves the profile in isolation but did not catch the nested Codex failure.

### P0 — owned preview tree terminates and ports are reusable

Exercise the exact preview start/stop implementation in a child supervisor or an extracted, sourceable helper. A useful harness starts two nested listener descendants, records their fingerprints, calls the production stop path, and then binds fresh listeners to the same ports.

Assertions:

- The recorded preview parent and every verified descendant exit.
- Ports 4173 and 5173 have no listeners after `stop_owned_preview` returns.
- An unrelated listener/process is never signalled, even if its command line resembles Vite or the API.
- `PW_REUSE_SERVER` is absent before regression.
- Regression can start its own Playwright servers immediately.
- After regression, cycle two starts a new owned preview, passes both identity-aware health checks and records a new preview fingerprint.
- Cleanup waits for confirmed port release with a bounded timeout and fails with an explicit lifecycle error rather than continuing with stale listeners.

The test should fail against a wrapper process that exits while orphaning its API/Vite children; this is the exact behavior the dry run missed.

### P0 — failed integration cannot advance to regression

Run a two-role fake-Codex cycle in which workers produce valid reports but the integrator produces an invalid role or exits non-zero.

Assertions:

- The cycle state becomes failed/checkpointed-with-failures with the integrator error retained.
- `npm run test:regression` is not launched.
- The next cycle is not started from an unintegrated tree.
- Worker and integrator PID/watchdog records are removed only after their exact fingerprinted processes exit.
- A successful rerun can resume the saved sessions and replace the failed cycle state.

Cycle one showed that setting `RUN_FAILED=1` alone is insufficient when control flow still reaches regression.

### P1 — structured role contract

Strengthen and test the report contract at both prompt and validator layers.

Assertions:

- Every role prompt states the exact required `role` value in its final JSON; the integrator explicitly requires `"role": "integrator"`.
- A valid-schema report with the wrong role is rejected.
- A report missing any required array/string is rejected.
- A report with `status: failed` is rejected as a failed run.
- A correct integrator report is accepted on a fresh session and on `exec resume`.
- Saved session IDs are accepted only in the existing UUID form; an invalid record starts a bounded new session and is replaced only after a valid `thread.started` event.

The generic schema may keep `role` as a string because role is dynamic, but the supervisor's per-run equality check must remain authoritative.

### P1 — complete two-cycle smoke test

Extend the fake-Codex harness to two cycles with preview and regression commands replaced by deterministic local fixtures or extracted lifecycle helpers.

Assertions:

- Cycle one and cycle two select the expected rotated roles.
- The integrator runs once after all workers exit in each cycle.
- Regression runs exactly once per successfully integrated cycle.
- The second cycle obtains a fresh preview and does not reuse stale build state.
- `agentRuns`, cycle/phase, heartbeat and final state are internally consistent.
- The configured worker, run, retry and wall-clock limits remain enforced.
- No stale runtime lock, counter lock, PID file or listener remains after successful completion.

### P1 — timeout and stop identity races

Keep the existing stop tests and add the paths currently exercised only by source inspection.

Assertions:

- An agent watchdog terminates only the worker whose current fingerprint matches its recorded fingerprint.
- If the worker exits and its PID is reused before the watchdog fires, the new process survives.
- The runtime watchdog requests stop only for the exact supervisor identity.
- A stop request arriving during workers, integration, preview shutdown and regression produces the same bounded cleanup guarantees.
- A timed-out worker cannot leave a child Codex process, watchdog, preview listener or `.id.pid` record.
- A decoy process in the repository working directory survives all cleanup paths.

## Harness design safeguards

- Use temporary repositories/runtime roots and generated canaries; never read or copy a real candidate record.
- Use dynamically selected listener ports for extracted helper tests where possible. Keep one serial integration test for the production 4173/5173 pair and skip with an explicit reason if either port is externally occupied.
- Never use `pkill`, `killall`, unscoped process groups or command-line-only identity.
- Capture child PIDs and fingerprints before signalling. Verify descendants belong to the recorded preview tree and repository before termination.
- Keep total fake-cycle runtime below 30 seconds and use bounded waits rather than sleeps as success criteria.
- Verify the report/log output contains no private canary content, environment secrets or credential-shaped values.

## Acceptance gate for supervisor restart

Do not claim persistent multi-cycle execution repaired until all of the following pass in one settled tree:

1. `bash -n run.sh stop.sh status.sh scripts/*.sh`.
2. The full orchestrator security unit suite, including the fake-Codex non-dry launch, private-role behavior, preview teardown/port reuse, two-cycle restart, invalid-integrator short-circuit and watchdog identity tests.
3. A bounded real one-worker cycle that creates a valid role report, followed by a valid integrator report, regression, preview restart and a clean second-cycle start.
4. `./status.sh` shows no stale active role, listener, lock or PID after graceful completion.
5. The canonical product regression is rerun only after the repaired integrator succeeds.

Until then, the previous 99-unit / 122-browser product gate remains valid for the settled application tree, but cycle one is not autonomous-development evidence and must remain recorded as failed.
