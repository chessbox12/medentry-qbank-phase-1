# Persistent autonomous development

`./run.sh` is the only supported autonomous entry point. It supervises up to six concurrent Codex CLI workers selected from eight rotating roles, resumes saved sessions, launches a localhost preview, applies bounded retry/backoff, runs a sequential integration pass and finishes each cycle with the functional and visual regression gate.

The installed CLI was verified before this system was configured:

- Codex CLI: `0.179.0` (`aarch64-apple-darwin`)
- Supported: `codex exec`, persisted sessions, `exec resume`, `--subagents` / `--no-subagents`, `--worktree`, profiles and per-invocation feature flags
- The CLI workspace sandbox does not expose a path-level read-denial flag; this host provides `/usr/bin/sandbox-exec`, which the supervisor stacks around each CLI process
- No supported numeric `max_agents` or `--workers` setting exists in this version

The supervisor therefore runs up to six separate native `codex exec` worker sessions. It does not alter `~/.codex/config.toml`, enable experimental global features, or use the approval/sandbox bypass flag.
The CLI `--worktree` option was not used for role isolation because it starts from tracked repository state and would omit the current uncommitted/untracked implementation. Native deny policies preserve the exact shared working tree while the existing non-overlapping ownership guard prevents code conflicts.

## Lifecycle

```bash
./run.sh       # foreground supervisor; safe to interrupt
./status.sh    # read-only checkpoint and process summary
./stop.sh      # request a graceful stop
```

Trusted runtime files are stored in a private SHA-256-keyed per-repository directory beneath `~/.medentry-qbank-orchestrator/`, outside the worker-writable project; `./status.sh` prints the exact derived path. Isolated automation tests may set the task-specific `ME_ORCHESTRATOR_RUNTIME_ROOT` to another absolute non-symlinked directory outside the repository. Persistent engineering state stays in the root trackers and per-role checkpoints. Worker sessions are resumed from `<private-runtime>/sessions/<role>.id` on later cycles and invocations. Project-root `.orchestrator/` content is legacy/untrusted and is never used for configuration, reports, sessions, process identity or bundle authorization.

`status.sh` is structurally read-only and re-enters under a native policy that denies every filesystem write (except the `/dev/null` sink) and every read of `data/imported/`. It never creates a missing runtime. Before entering that policy, it reads only the trusted external PID records and captures repository-cwd/start-time fingerprints; the sandboxed renderer uses those fingerprints rather than treating `kill -0` as proof of an active role. Git inspection sets `GIT_OPTIONAL_LOCKS=0`. Status reports worker/cycle, wall-clock, timeout, retry and agent-run limits, and lists only fingerprint-verified workers or the integrator as active.
Only valid Codex thread UUIDs are resumed. Dry runs never replace saved session IDs, and an invalid or stale placeholder is ignored so the next real turn can create a bounded replacement instead of entering a permanent resume-failure loop.

The supervisor always enters the repository root before recording its PID, so `stop.sh` can verify the process safely even when `run.sh` was launched from another directory. A stop request is written only after the exact PID start identity, repository working directory and `run.sh` command have all been verified. Identity is checked again immediately before the single `TERM` signal and throughout the bounded graceful wait; stale, reused or unrelated PIDs are never signalled, broad process matching is never used and no force kill is issued. It reuses only the preview process it started and fingerprinted itself. Any externally owned listener—even one serving this repository—must be stopped first, because post-integration regression cannot prove that an external process loaded the latest server code. The owned API must attest test mode, the exact isolated database identity and synthetic fixtures; unexpected, stale or partial listeners stop the run. `lsof` is therefore a required local safety dependency.

Copy `orchestration/config.env.example` to `<private-runtime>/config.env` to override limits. The parser accepts only documented `ME_*` `KEY=value` entries; it never sources shell. Symlinked runtime/config paths are rejected. Defaults are intentionally bounded. A value of zero is accepted only for `ME_MAX_RETRIES`; worker, cycle, wall-clock, timeout and agent-run budgets must be positive.

## Concurrency and ownership

The rotating roles are `reference`, `practice`, `questions`, `review`, `mocks`, `qa`, `question_data` and `sidebar`; no more than six run concurrently. `ME_ROLE_OFFSET` selects the first role for a run, and later cycles rotate by the worker count. Path ownership is defined in `orchestration/roles/`. Workers run concurrently in the same repository only because their writable paths do not overlap. A content-hash ownership guard rejects worker-stage changes outside the union of those paths. New or replaced symlinks are recorded and rejected rather than disappearing from that inventory. Structured reports are then checked so every changed worker path is attributed to the role that owns it; missing, invalid or cross-role reports stop the cycle before integration. Shared files, root trackers, server code, integration tests and deployment configuration belong to the sequential integrator. Workers may author and list focused Playwright tests, but only the integrator executes browser tests so parallel roles cannot collide on shared ports or the isolated SQLite database.

Workers never commit, push or deploy. The autonomous loop never consumes official mock attempts. Private candidates may remain under ignored `data/imported/` while the shared supervisor runs. Every Codex process is wrapped in a second, native macOS sandbox in addition to the CLI `workspace-write` sandbox. `question_data` receives read-only access to the exact canonical import root; all other workers and the sequential integrator are denied reads and writes to the root and every descendant. The deny policy also prevents renaming or replacing the root, blocks Apple-event delegation, and is inherited by subprocesses. The supervisor validates both generated policies with a synthetic canary before launching work and fails closed when native isolation is unavailable.

During shared Phase 1 runs, no role—including `question_data`—may create or modify private imports. Import generation remains a separate, explicitly invoked question-data-only workflow. The shared ownership inventory deliberately skips `data/imported/`, so the unsandboxed supervisor does not open or hash candidate contents. Private-tree immutability is enforced at the operating-system boundary; adversarial unit tests verify denied reads/copies/writes and preservation of the six current manifests across a canonical dry run. Import writes in the separate manual workflow still revalidate symlink confinement immediately before each filesystem write, but Node does not provide a portable directory-handle `openat` transaction; a hostile same-account process racing that manual workflow remains outside this local evaluation threat model.

Isolation gates are exact and fail closed:

1. Resolve `data/imported/` to a canonical, non-symlinked directory beneath the canonical `data/` parent.
2. Require the verified macOS `/usr/bin/sandbox-exec` facility; unsupported hosts do not fall back to prompt-only confidentiality.
3. Generate profiles only in the external trusted runtime and prove their read/write behavior against a synthetic canary.
4. Wrap new and resumed Codex sessions for every worker and the integrator; child commands inherit the outer denial.
5. Keep private imports outside shared content hashing and grant no role an ownership prefix for that tree.
6. Require the focused adversarial unit suite and canonical dry run to pass before using the supervisor.

## Checkpoints and reports

- `orchestration/checkpoints/<role>.md`: durable role context
- `<private-runtime>/reports/<cycle>/<role>.json`: structured final response for one worker turn
- `<private-runtime>/logs/`: JSONL Codex events and local server/test logs
- `<private-runtime>/state.json`: current supervisor phase and bounded counters
- `evaluation/diffs/latest-run.json`: most recent visual-regression result

The integrator reads all role reports, reviews the combined diff, runs regression, and updates `BUG_QUEUE.json`, `PARITY_MATRIX.json`, `PROGRESS.md` and `TEST_RESULTS.md`.
Missing or malformed structured reports are retried within the configured budget. Before integration, the ownership guard also verifies that every changed worker path was reported by the role that owns it.
An agent report with `status: failed` is treated as a failed attempt and receives the same bounded retry/backoff handling; `partial` and `blocked` remain valid checkpoints for sequential integration.
