import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const helper = resolve(root, 'scripts/orchestrator-runtime.sh');

function bash(script: string, args: string[] = [], environment: NodeJS.ProcessEnv = {}) {
  return spawnSync('bash', ['-c', script, 'bash', ...args], {
    cwd: root,
    env: { ...process.env, ...environment },
    encoding: 'utf8',
  });
}

function processIsAlive(pid: number | undefined) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe('trusted autonomous runtime boundary', () => {
  it('derives runtime outside the worker project and rejects a symlinked runtime base', () => {
    const runtimeBase = join(mkdtempSync(join(tmpdir(), 'medentry-runtime-base-')), 'trusted-runtime');
    const outside = mkdtempSync(join(tmpdir(), 'medentry-runtime-outside-'));
    const derived = bash('source "$1"; medentry_runtime_dir "$2"', [helper, root], { ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase });
    expect(derived.status).toBe(0);
    expect(derived.stdout.trim()).toMatch(new RegExp(`^${runtimeBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`));
    const insideProject = bash('source "$1"; medentry_runtime_dir "$2"', [helper, root], { ME_ORCHESTRATOR_RUNTIME_ROOT: join(root, '.trusted-runtime') });
    expect(insideProject.status).not.toBe(0);
    expect(insideProject.stderr).toMatch(/outside the worker project/);

    symlinkSync(outside, runtimeBase);
    const rejected = bash('source "$1"; runtime="$(medentry_runtime_dir "$2")"; medentry_prepare_runtime_tree "$runtime"', [helper, root], { ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase });
    expect(rejected.status).not.toBe(0);
    expect(rejected.stderr).toMatch(/runtime symlink/);
  });

  it('parses only allowlisted typed configuration data without executing it', () => {
    const directory = mkdtempSync(join(tmpdir(), 'medentry-config-'));
    const marker = join(directory, 'executed');
    const malicious = join(directory, 'config.env');
    writeFileSync(malicious, `ME_MAX_WORKERS=1;touch${marker}\n`);
    const rejected = bash('source "$1"; medentry_load_config "$2"', [helper, malicious]);
    expect(rejected.status).not.toBe(0);
    expect(existsSync(marker)).toBe(false);

    const valid = join(directory, 'valid.env');
    writeFileSync(valid, 'ME_MAX_WORKERS=4\nME_DRY_RUN=1\nME_CODEX_MODEL=gpt-5-codex\n');
    const accepted = bash('source "$1"; medentry_load_config "$2"; printf "%s:%s:%s" "$ME_MAX_WORKERS" "$ME_DRY_RUN" "$ME_CODEX_MODEL"', [helper, valid]);
    expect(accepted.status).toBe(0);
    expect(accepted.stdout).toBe('4:1:gpt-5-codex');
  });

  it('retries blocked and failed reports while accepting only completed or partial work', () => {
    for (const status of ['completed', 'partial']) {
      const accepted = bash('source "$1"; medentry_report_status_is_success "$2"', [helper, status]);
      expect(accepted.status, status).toBe(0);
    }
    for (const status of ['blocked', 'failed', 'unknown', '']) {
      const rejected = bash('source "$1"; medentry_report_status_is_success "$2"', [helper, status]);
      expect(rejected.status, status).not.toBe(0);
    }
  });

  it('enforces per-role private read and write isolation with a native inherited sandbox', () => {
    const repository = mkdtempSync(join(tmpdir(), 'medentry-private-sandbox-'));
    const runtimeBase = join(mkdtempSync(join(tmpdir(), 'medentry-private-runtime-')), 'trusted-runtime');
    const privateManifest = join(repository, 'data', 'imported', 'synthetic-candidate.json');
    mkdirSync(dirname(privateManifest), { recursive: true });
    writeFileSync(privateManifest, '{"synthetic":"sandbox-canary"}\n');
    const isolated = bash(`
      source "$1"
      runtime="$(medentry_runtime_dir "$2")"
      medentry_prepare_runtime_tree "$runtime"
      private_root="$(medentry_private_import_root "$2")"
      non_question="$runtime/sandbox/non-question.sb"
      question_data="$runtime/sandbox/question-data.sb"
      codex_root="$runtime/codex-state"
      temp_root="$runtime/temp"
      mkdir "$codex_root" "$temp_root"
      sandbox_args=(-D "PRIVATE_ROOT=$private_root" -D "PROJECT_ROOT=$2" -D "RUNTIME_ROOT=$runtime" -D "CODEX_ROOT=$codex_root" -D "TEMP_ROOT=$temp_root")
      medentry_write_role_sandbox_profile "$runtime" "$non_question" "$private_root" non_question "$2" "$codex_root" "$temp_root"
      medentry_write_role_sandbox_profile "$runtime" "$question_data" "$private_root" question_data "$2" "$codex_root" "$temp_root"
      if /usr/bin/sandbox-exec -f "$non_question" "\${sandbox_args[@]}" /bin/cat "$3" > "$2/copied.json" 2>/dev/null; then exit 21; fi
      if [[ -s "$2/copied.json" ]]; then exit 22; fi
      if /usr/bin/sandbox-exec -f "$non_question" "\${sandbox_args[@]}" /bin/ls "$private_root" >/dev/null 2>&1; then exit 26; fi
      if /usr/bin/sandbox-exec -f "$non_question" "\${sandbox_args[@]}" /usr/bin/sandbox-exec -p '(version 1) (allow default)' /bin/cat "$3" >/dev/null 2>&1; then exit 27; fi
      /usr/bin/sandbox-exec -f "$question_data" "\${sandbox_args[@]}" /bin/cat "$3" >/dev/null
      if /usr/bin/sandbox-exec -f "$question_data" "\${sandbox_args[@]}" /bin/sh -c 'printf changed > "$1"' sh "$3" 2>/dev/null; then exit 23; fi
      if /usr/bin/sandbox-exec -f "$question_data" "\${sandbox_args[@]}" /usr/bin/touch "$private_root/new-private-output.json" 2>/dev/null; then exit 24; fi
      if /usr/bin/sandbox-exec -f "$question_data" "\${sandbox_args[@]}" /bin/mv "$private_root" "$2/replaced-import-root" 2>/dev/null; then exit 25; fi
      /usr/bin/sandbox-exec -f "$non_question" "\${sandbox_args[@]}" /usr/bin/touch "$2/allowed-project-write"
      /usr/bin/sandbox-exec -f "$non_question" "\${sandbox_args[@]}" /usr/bin/touch "$runtime/allowed-runtime-write"
      /usr/bin/sandbox-exec -f "$non_question" "\${sandbox_args[@]}" /usr/bin/touch "$codex_root/allowed-codex-write"
      /usr/bin/sandbox-exec -f "$non_question" "\${sandbox_args[@]}" /usr/bin/touch "$temp_root/allowed-temp-write"
      if /usr/bin/sandbox-exec -f "$non_question" "\${sandbox_args[@]}" /usr/bin/touch "$4" 2>/dev/null; then exit 28; fi
    `, [helper, repository, privateManifest, join(dirname(runtimeBase), 'forbidden-outside')], { ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase });
    expect(isolated.status, isolated.stderr).toBe(0);
    expect(readFileSync(privateManifest, 'utf8')).toBe('{"synthetic":"sandbox-canary"}\n');
    expect(existsSync(join(repository, 'data', 'imported', 'new-private-output.json'))).toBe(false);
  });

  it('rejects planted runtime file links and mismatched process start identities', async () => {
    const runtimeBase = join(mkdtempSync(join(tmpdir(), 'medentry-target-base-')), 'trusted-runtime');
    const runtimeResult = bash('source "$1"; runtime="$(medentry_runtime_dir "$2")"; medentry_prepare_runtime_tree "$runtime"; printf "%s" "$runtime"', [helper, root], { ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase });
    expect(runtimeResult.status).toBe(0);
    const runtime = runtimeResult.stdout;
    const outside = join(dirname(runtimeBase), 'outside');
    writeFileSync(outside, 'untouched');
    symlinkSync(outside, join(runtime, 'state.json'));
    const targetRejected = bash('source "$1"; medentry_assert_safe_runtime_target "$2" "$2/state.json"', [helper, runtime], { ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase });
    expect(targetRejected.status).not.toBe(0);

    const sleeper = spawn('sleep', ['5'], { cwd: root });
    try {
      const identity = bash('source "$1"; medentry_process_fingerprint "$2"', [helper, String(sleeper.pid)]);
      expect(identity.status).toBe(0);
      const exact = bash('source "$1"; medentry_process_matches "$2" "$3"', [helper, String(sleeper.pid), identity.stdout.trim()]);
      const mismatch = bash('source "$1"; medentry_process_matches "$2" reused-pid-identity', [helper, String(sleeper.pid)]);
      expect(exact.status).toBe(0);
      expect(mismatch.status).not.toBe(0);
    } finally {
      sleeper.kill('SIGTERM');
    }
  });

  it('refuses an ownership baseline containing a pre-existing symlink', () => {
    const repository = mkdtempSync(join(tmpdir(), 'medentry-ownership-'));
    const snapshot = join(tmpdir(), `medentry-ownership-${Date.now()}.json`);
    mkdirSync(join(repository, 'src', 'pages'), { recursive: true });
    symlinkSync(join(root, 'src', 'pages', 'Practice.tsx'), join(repository, 'src', 'pages', 'Practice.tsx'));
    const result = spawnSync('node', [resolve(root, 'scripts/ownership-guard.mjs'), 'snapshot', snapshot], {
      cwd: repository,
      encoding: 'utf8',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/refuses pre-existing symlinks/);
  });

  it('keeps private imports out of shared ownership hashing and grants no role a writable prefix', () => {
    const repository = mkdtempSync(join(tmpdir(), 'medentry-private-ownership-'));
    const snapshot = join(tmpdir(), `medentry-private-ownership-${Date.now()}.json`);
    const reportDirectory = join(repository, 'reports');
    const imported = join(repository, 'data', 'imported', 'dm.bundle.json');
    mkdirSync(dirname(imported), { recursive: true });
    mkdirSync(reportDirectory, { recursive: true });
    writeFileSync(imported, '{"synthetic":1}\n');
    expect(spawnSync('node', [resolve(root, 'scripts/ownership-guard.mjs'), 'snapshot', snapshot], { cwd: repository }).status).toBe(0);
    expect(readFileSync(snapshot, 'utf8')).not.toContain('data/imported');
    writeFileSync(imported, '{"synthetic":2}\n');
    writeFileSync(join(reportDirectory, 'question_data.json'), JSON.stringify({ role: 'question_data', filesChanged: ['data/imported/dm.bundle.json'] }));
    const rejected = spawnSync('node', [
      resolve(root, 'scripts/ownership-guard.mjs'),
      'check-reports',
      snapshot,
      reportDirectory,
      'question_data',
    ], { cwd: repository, encoding: 'utf8' });
    expect(rejected.status).not.toBe(0);
    expect(rejected.stdout).toMatch(/question_data reported non-owned path/);
  });

  it('leaves all six synthetic private manifests unchanged during a canonical dry run', () => {
    // A clean checkout must be testable without access to personal source banks.
    const tempRoot = mkdtempSync(join(tmpdir(), 'medentry-canonical-dry-run-'));
    const isolatedRoot = makeTestProject(tempRoot);
    const importedRoot = join(isolatedRoot, 'data', 'imported');
    const expectedManifests = [
      'dm-validation-candidates-current.json',
      'dm-validation-candidates.json',
      'qr-validation-candidates-current.json',
      'qr-validation-candidates.json',
      'vr-validation-candidates-current.json',
      'vr-validation-candidates.json',
    ];
    for (const name of expectedManifests) {
      writeFileSync(join(importedRoot, name), JSON.stringify({ synthetic: name, records: [] }));
    }
    expect(readdirSync(importedRoot).sort()).toEqual(expectedManifests.slice().sort());
    const metadata = () => Object.fromEntries(expectedManifests.map((name) => {
      const stat = lstatSync(join(importedRoot, name));
      return [name, {
        device: stat.dev,
        inode: stat.ino,
        mode: stat.mode,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        ctimeMs: stat.ctimeMs,
        birthtimeMs: stat.birthtimeMs,
      }];
    }));
    const before = metadata();
    const runtimeBase = join(tempRoot, 'trusted-runtime');
    // A dry run probes the CLI version but must never run an actual worker.
    const bin = mkdtempSync(join(tempRoot, 'dry-run-bin-'));
    writeFileSync(join(bin, 'codex'), '#!/bin/bash\n[[ "$1" == "--version" ]] || exit 91\nprintf "codex-cli 0.179.0\\n"\n', { mode: 0o755 });
    const dryRun = spawnSync('bash', [resolve(isolatedRoot, 'run.sh')], {
      cwd: isolatedRoot,
      env: {
        ...process.env,
        PATH: bin + ':' + (process.env.PATH ?? ''),
        CODEX_HOME: mkdtempSync(join(tempRoot, 'synthetic-codex-')),
        ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase,
        ME_MAX_WORKERS: '2',
        ME_MAX_CYCLES: '1',
        ME_MAX_RUNTIME_SECONDS: '3600',
        ME_AGENT_TIMEOUT_SECONDS: '10',
        ME_REGRESSION_TIMEOUT_SECONDS: '10',
        ME_MAX_RETRIES: '0',
        ME_RETRY_BASE_SECONDS: '1',
        ME_RATE_LIMIT_COOLDOWN_SECONDS: '1',
        ME_MAX_AGENT_RUNS: '3',
        ME_ROLE_OFFSET: '6',
        ME_RUN_REGRESSION: '0',
        ME_START_PREVIEW: '0',
        ME_DRY_RUN: '1',
      },
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(dryRun.status, `${dryRun.stdout}\n${dryRun.stderr}`).toBe(0);
    expect(dryRun.stdout).toContain('[cycle 1] question_data attempt 1');
    expect(dryRun.stdout).toContain('[cycle 1] sidebar attempt 1');
    expect(readdirSync(importedRoot).sort()).toEqual(expectedManifests.slice().sort());
    expect(metadata()).toEqual(before);
  }, 300_000);

  function makeTestProject(tempRoot: string) {
    const isolatedRoot = join(tempRoot, 'project');
    mkdirSync(isolatedRoot);
    for (const path of [
      'AGENTS.md', 'index.html', 'package.json', 'run.sh', 'status.sh', 'stop.sh',
      'vite.config.ts', 'vitest.config.ts', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json',
      'src', 'server', 'scripts', 'orchestration',
    ]) cpSync(resolve(root, path), join(isolatedRoot, path), { recursive: true });
    symlinkSync(resolve(root, 'node_modules'), join(isolatedRoot, 'node_modules'));
    mkdirSync(join(isolatedRoot, 'data', 'imported'), { recursive: true });
    return isolatedRoot;
  }

  it('restarts its owned preview across two cycles without leaving localhost listeners', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'medentry-preview-lifecycle-'));
    const isolatedRoot = makeTestProject(tempRoot);
    const fakeBin = join(tempRoot, 'bin');
    const runtimeBase = join(tempRoot, 'runtime-base');
    mkdirSync(fakeBin);
    const fakeCodex = join(fakeBin, 'codex');
    writeFileSync(fakeCodex, `#!/bin/bash
if [[ "\${1:-}" == "--version" ]]; then printf 'codex-cli 0.179.0\\n'; exit 0; fi
schema=''
report=''
while (( $# > 0 )); do
  case "$1" in
    --output-schema) schema="$2"; shift 2 ;;
    -o|--output-last-message) report="$2"; shift 2 ;;
    *) shift ;;
  esac
done
role="$(/usr/bin/jq -r '.properties.role.enum[0]' "$schema")"
printf '{"role":"%s","status":"completed","summary":"synthetic lifecycle worker","filesChanged":[],"testsRun":[],"blockers":[],"queueRecommendations":[]}\\n' "$role" > "$report"
printf '{"type":"thread.started","thread_id":"00000000-0000-0000-0000-000000000001"}\\n'
/bin/sleep 0.5
`);
    chmodSync(fakeCodex, 0o755);
    const fakeNpm = join(fakeBin, 'npm');
    writeFileSync(fakeNpm, '#!/bin/bash\nprintf "synthetic regression passed\\n"\n');
    chmodSync(fakeNpm, 0o755);

    const lifecycle = spawnSync('bash', [resolve(isolatedRoot, 'run.sh')], {
      cwd: isolatedRoot,
      env: {
        ...process.env,
        CODEX_HOME: mkdtempSync(join(tempRoot, 'synthetic-codex-')),
        PATH: `${fakeBin}:${process.env.PATH ?? ''}`,
        TMPDIR: tempRoot,
        ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase,
        ME_MAX_WORKERS: '1',
        ME_MAX_CYCLES: '2',
        ME_MAX_RUNTIME_SECONDS: '3600',
        ME_AGENT_TIMEOUT_SECONDS: '10',
        ME_REGRESSION_TIMEOUT_SECONDS: '10',
        ME_MAX_RETRIES: '0',
        ME_RETRY_BASE_SECONDS: '1',
        ME_RATE_LIMIT_COOLDOWN_SECONDS: '1',
        ME_MAX_AGENT_RUNS: '4',
        ME_RUN_REGRESSION: '1',
        ME_START_PREVIEW: '1',
        ME_DRY_RUN: '0',
      },
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(lifecycle.status, `${lifecycle.stdout}\n${lifecycle.stderr}`).toBe(0);
    expect(lifecycle.stdout.match(/Starting isolated localhost preview/g)).toHaveLength(2);
    const isolatedHelper = resolve(isolatedRoot, 'scripts/orchestrator-runtime.sh');
    const runtimeResult = bash('source "$1"; medentry_runtime_dir "$2"', [isolatedHelper, realpathSync(isolatedRoot)], { ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase });
    expect(runtimeResult.status).toBe(0);
    const state = JSON.parse(readFileSync(join(runtimeResult.stdout.trim(), 'state.json'), 'utf8')) as { status: string; cycle: number; agentRuns: number };
    expect(state).toMatchObject({ status: 'completed', cycle: 2, agentRuns: 4 });
    for (const port of ['4173', '5173']) {
      const listener = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' });
      expect(listener.stdout.trim(), `unexpected listener on ${port}`).toBe('');
    }
  }, 300_000);

  it('retries blocked workers and never advances an exhausted block to integration or regression', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'medentry-blocked-worker-'));
    const isolatedRoot = join(tempRoot, 'project');
    const fakeBin = join(tempRoot, 'bin');
    mkdirSync(isolatedRoot);
    for (const path of ['AGENTS.md', 'package.json', 'run.sh', 'scripts', 'orchestration']) {
      cpSync(resolve(root, path), join(isolatedRoot, path), { recursive: true });
    }
    mkdirSync(join(isolatedRoot, 'data', 'imported'), { recursive: true });
    mkdirSync(fakeBin);
    const fakeCodex = join(fakeBin, 'codex');
    writeFileSync(fakeCodex, `#!/bin/bash
if [[ "\${1:-}" == "--version" ]]; then printf 'codex-cli 0.179.0\\n'; exit 0; fi
schema=''
report=''
while (( $# > 0 )); do
  case "$1" in
    --output-schema) schema="$2"; shift 2 ;;
    -o|--output-last-message) report="$2"; shift 2 ;;
    *) shift ;;
  esac
done
role="$(/usr/bin/jq -r '.properties.role.enum[0]' "$schema")"
counter="$TMPDIR/$FAKE_CODEX_MODE-$role.count"
attempt=0
if [[ -f "$counter" ]]; then attempt="$(/bin/cat "$counter")"; fi
attempt=$((attempt + 1))
printf '%s\\n' "$attempt" > "$counter"
status='completed'
if [[ "$FAKE_CODEX_MODE" == 'integrator-exhausted' ]]; then
  if [[ "$role" == 'integrator' ]]; then status='blocked'; fi
elif [[ "$role" != 'integrator' ]]; then
  if [[ "$FAKE_CODEX_MODE" == 'exhausted' || "$attempt" == '1' ]]; then status='blocked'; fi
fi
printf '{"role":"%s","status":"%s","summary":"synthetic blocked-report test","filesChanged":[],"testsRun":[],"blockers":[],"queueRecommendations":[]}\\n' "$role" "$status" > "$report"
printf '{"type":"thread.started","thread_id":"00000000-0000-0000-0000-000000000001"}\\n'
/bin/sleep 0.5
`);
    chmodSync(fakeCodex, 0o755);
    const fakeNpm = join(fakeBin, 'npm');
    writeFileSync(fakeNpm, '#!/bin/bash\n/usr/bin/touch "$TMPDIR/$FAKE_CODEX_MODE-regression-ran"\n');
    chmodSync(fakeNpm, 0o755);

    const runMode = (mode: 'retry' | 'exhausted' | 'integrator-exhausted', maxAgentRuns: string) => {
      const runtimeBase = join(tempRoot, `${mode}-runtime`);
      const result = spawnSync('bash', [resolve(isolatedRoot, 'run.sh')], {
        cwd: isolatedRoot,
        env: {
          ...process.env,
          CODEX_HOME: mkdtempSync(join(tempRoot, 'synthetic-codex-')),
          PATH: `${fakeBin}:${process.env.PATH ?? ''}`,
          TMPDIR: tempRoot,
          FAKE_CODEX_MODE: mode,
          ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase,
          ME_MAX_WORKERS: '1',
          ME_MAX_CYCLES: '1',
          ME_MAX_RUNTIME_SECONDS: '3600',
          ME_AGENT_TIMEOUT_SECONDS: '10',
          ME_REGRESSION_TIMEOUT_SECONDS: '10',
          ME_MAX_RETRIES: '1',
          ME_RETRY_BASE_SECONDS: '1',
          ME_RATE_LIMIT_COOLDOWN_SECONDS: '1',
          ME_MAX_AGENT_RUNS: maxAgentRuns,
          ME_RUN_REGRESSION: '1',
          ME_START_PREVIEW: '0',
          ME_DRY_RUN: '0',
        },
        encoding: 'utf8',
        timeout: 30_000,
      });
      const helperPath = resolve(isolatedRoot, 'scripts/orchestrator-runtime.sh');
      const runtimeResult = bash('source "$1"; medentry_runtime_dir "$2"', [helperPath, realpathSync(isolatedRoot)], { ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase });
      expect(runtimeResult.status).toBe(0);
      return { result, runtime: runtimeResult.stdout.trim() };
    };

    const retried = runMode('retry', '3');
    expect(retried.result.status, `${retried.result.stdout}\n${retried.result.stderr}`).toBe(0);
    expect(retried.result.stdout).toContain('[cycle 1] reference attempt 1');
    expect(retried.result.stdout).toContain('[cycle 1] reference attempt 2');
    expect(existsSync(join(retried.runtime, 'reports', 'cycle-1', 'integrator.json'))).toBe(true);
    expect(existsSync(join(tempRoot, 'retry-regression-ran'))).toBe(true);

    const exhausted = runMode('exhausted', '2');
    expect(exhausted.result.status, `${exhausted.result.stdout}\n${exhausted.result.stderr}`).toBe(1);
    expect(exhausted.result.stdout).toContain('[cycle 1] reference attempt 2');
    expect(existsSync(join(exhausted.runtime, 'reports', 'cycle-1', 'integrator.json'))).toBe(false);
    expect(existsSync(join(tempRoot, 'exhausted-regression-ran'))).toBe(false);
    const state = JSON.parse(readFileSync(join(exhausted.runtime, 'state.json'), 'utf8')) as { status: string; lastError: string };
    expect(state.status).toBe('failed');
    expect(state.lastError).toMatch(/worker\(s\) failed/);

    const integratorBlocked = runMode('integrator-exhausted', '3');
    expect(integratorBlocked.result.status, `${integratorBlocked.result.stdout}\n${integratorBlocked.result.stderr}`).toBe(1);
    expect(integratorBlocked.result.stdout).toContain('[cycle 1] integrator attempt 1');
    expect(integratorBlocked.result.stdout).toContain('[cycle 1] integrator attempt 2');
    expect(existsSync(join(tempRoot, 'integrator-exhausted-regression-ran'))).toBe(false);
    const integratorState = JSON.parse(readFileSync(join(integratorBlocked.runtime, 'state.json'), 'utf8')) as { status: string; lastError: string };
    expect(integratorState.status).toBe('failed');
    expect(integratorState.lastError).toMatch(/integrator failed/);
  }, 300_000);

  it('keeps status strictly read-only while reporting bounded limits and only fingerprint-verified active roles', () => {
    const absentRuntimeBase = join(mkdtempSync(join(tmpdir(), 'medentry-status-absent-')), 'not-created');
    const absent = spawnSync('bash', [resolve(root, 'status.sh')], {
      cwd: root,
      env: { ...process.env, ME_ORCHESTRATOR_RUNTIME_ROOT: absentRuntimeBase },
      encoding: 'utf8',
    });
    expect(absent.status, absent.stderr).toBe(0);
    expect(existsSync(absentRuntimeBase)).toBe(false);

    const runtimeBase = join(mkdtempSync(join(tmpdir(), 'medentry-status-runtime-')), 'trusted-runtime');
    const runtimeResult = bash('source "$1"; runtime="$(medentry_runtime_dir "$2")"; medentry_prepare_runtime_tree "$runtime"; printf "%s" "$runtime"', [helper, root], { ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase });
    expect(runtimeResult.status).toBe(0);
    const runtime = runtimeResult.stdout;
    const worker = spawn('sleep', ['30'], { cwd: root });
    try {
      const fingerprint = bash('source "$1"; medentry_process_fingerprint "$2"', [helper, String(worker.pid)]);
      expect(fingerprint.status).toBe(0);
      writeFileSync(join(runtime, 'state.json'), JSON.stringify({
        status: 'running', cycle: 2, phase: 'workers', agentRuns: 5, maxAgentRuns: 12,
        maxWorkers: 2, maxCycles: 4, maxRuntimeSeconds: 600, agentTimeoutSeconds: 90,
        regressionTimeoutSeconds: 120, maxRetries: 1, roleCount: 8, roleOffset: 3,
        elapsedSeconds: 45, heartbeatEpoch: 1, lastError: '', logDirectory: join(runtime, 'logs'),
      }));
      writeFileSync(join(runtime, 'workers.pids'), `${worker.pid} ${fingerprint.stdout.trim()} practice\n${worker.pid} reused-pid-fingerprint review\n`);
      writeFileSync(join(runtime, 'sessions', 'integrator.id.pid'), `${worker.pid} ${fingerprint.stdout.trim()}\n`);
      const observedFiles = ['state.json', 'workers.pids', 'sessions/integrator.id.pid'];
      const before = Object.fromEntries(observedFiles.map((path) => {
        const stat = lstatSync(join(runtime, path));
        return [path, { size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs, mode: stat.mode }];
      }));
      const status = spawnSync('bash', [resolve(root, 'status.sh')], {
        cwd: root,
        env: { ...process.env, ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase },
        encoding: 'utf8',
      });
      expect(status.status, status.stderr).toBe(0);
      expect(status.stdout).toContain('Worker/cycle limits: 2 workers; 4 cycles');
      expect(status.stdout).toContain('Runtime limit: 600s');
      expect(status.stdout).toContain('Timeouts: agent=90s; regression=120s');
      expect(status.stdout).toContain('practice: PID');
      expect(status.stdout).toContain('(running; identity verified)');
      expect(status.stdout).toContain('review: PID');
      expect(status.stdout).toContain('(identity mismatch; not active)');
      expect(status.stdout).toContain('Active roles: practice integrator');
      const after = Object.fromEntries(observedFiles.map((path) => {
        const stat = lstatSync(join(runtime, path));
        return [path, { size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs, mode: stat.mode }];
      }));
      expect(after).toEqual(before);
    } finally {
      worker.kill('SIGTERM');
    }
  }, 300_000);

  it('refuses stale, reused or non-supervisor stop targets without signalling or creating a request', () => {
    const runtimeBase = join(mkdtempSync(join(tmpdir(), 'medentry-stop-refusal-')), 'trusted-runtime');
    const runtimeResult = bash('source "$1"; runtime="$(medentry_runtime_dir "$2")"; medentry_prepare_runtime_tree "$runtime"; printf "%s" "$runtime"', [helper, root], { ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase });
    expect(runtimeResult.status).toBe(0);
    const runtime = runtimeResult.stdout;
    const sleeper = spawn('sleep', ['30'], { cwd: root });
    try {
      writeFileSync(join(runtime, 'run.pid'), `${sleeper.pid} reused-pid-fingerprint\n`);
      const mismatch = spawnSync('bash', [resolve(root, 'stop.sh')], {
        cwd: root,
        env: { ...process.env, ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase },
        encoding: 'utf8',
      });
      expect(mismatch.status).toBe(1);
      expect(mismatch.stderr).toMatch(/identity; no signal was sent/);
      expect(processIsAlive(sleeper.pid)).toBe(true);
      expect(existsSync(join(runtime, 'stop.request'))).toBe(false);

      const fingerprint = bash('source "$1"; medentry_process_fingerprint "$2"', [helper, String(sleeper.pid)]);
      expect(fingerprint.status).toBe(0);
      writeFileSync(join(runtime, 'run.pid'), `${sleeper.pid} ${fingerprint.stdout.trim()}\n`);
      const wrongCommand = spawnSync('bash', [resolve(root, 'stop.sh')], {
        cwd: root,
        env: { ...process.env, ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase },
        encoding: 'utf8',
      });
      expect(wrongCommand.status).toBe(1);
      expect(wrongCommand.stderr).toMatch(/does not look like this repository orchestrator/);
      expect(processIsAlive(sleeper.pid)).toBe(true);
      expect(existsSync(join(runtime, 'stop.request'))).toBe(false);
    } finally {
      sleeper.kill('SIGTERM');
    }
  });

  it('gracefully stops only the exact repository-fingerprinted supervisor process', () => {
    const runtimeBase = join(mkdtempSync(join(tmpdir(), 'medentry-stop-exact-')), 'trusted-runtime');
    const runtimeResult = bash('source "$1"; runtime="$(medentry_runtime_dir "$2")"; medentry_prepare_runtime_tree "$runtime"; printf "%s" "$runtime"', [helper, root], { ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase });
    expect(runtimeResult.status).toBe(0);
    const runtime = runtimeResult.stdout;
    const target = spawn('/bin/bash', ['-c', 'exec -a run.sh sleep 30'], { cwd: root });
    const decoy = spawn('sleep', ['30'], { cwd: root });
    try {
      const fingerprint = bash('source "$1"; medentry_process_fingerprint "$2"', [helper, String(target.pid)]);
      expect(fingerprint.status).toBe(0);
      writeFileSync(join(runtime, 'run.pid'), `${target.pid} ${fingerprint.stdout.trim()}\n`);
      const stopped = spawnSync('bash', [resolve(root, 'stop.sh')], {
        cwd: root,
        env: { ...process.env, ME_ORCHESTRATOR_RUNTIME_ROOT: runtimeBase },
        encoding: 'utf8',
        timeout: 5_000,
      });
      expect(stopped.status, `${stopped.stdout}\n${stopped.stderr}`).toBe(0);
      expect(stopped.stdout).toMatch(/stopped gracefully|ended before the signal was delivered/);
      expect(processIsAlive(decoy.pid)).toBe(true);
      expect(existsSync(join(runtime, 'stop.request'))).toBe(true);
    } finally {
      target.kill('SIGTERM');
      decoy.kill('SIGTERM');
    }
  });

  it('never trusts project-root runtime/config or inherited private bundle activation', () => {
    const runScript = readFileSync(resolve(root, 'run.sh'), 'utf8');
    const statusScript = readFileSync(resolve(root, 'status.sh'), 'utf8');
    const stopScript = readFileSync(resolve(root, 'stop.sh'), 'utf8');
    for (const script of [runScript, statusScript, stopScript]) {
      expect(script).not.toContain('RUNTIME_DIR="$PROJECT_ROOT/.orchestrator"');
      expect(script).toContain('medentry_runtime_dir');
    }
    expect(runScript).not.toMatch(/source\s+"\$CONFIG_FILE"/);
    expect(runScript).toContain('unset MEDENTRY_IMPORTED_BANK_FILES MEDENTRY_TRUSTED_BUNDLE_DIGESTS MEDENTRY_TRUSTED_VALIDATION_DIGESTS');
    expect(runScript).toContain('unset PW_REUSE_SERVER');
    expect(runScript).toContain('/usr/bin/sandbox-exec');
    expect(runScript.match(/--sandbox workspace-write/g)).toHaveLength(2);
    expect(runScript).not.toContain('--sandbox danger-full-access');
    expect(runScript).not.toContain('--dangerously-bypass-approvals-and-sandbox');
    expect(runScript).toContain('-D "PROJECT_ROOT=$PROJECT_ROOT"');
    expect(runScript).toContain('-D "RUNTIME_ROOT=$RUNTIME_DIR"');
    expect(runScript).toContain('capture_owned_preview_listeners');
    expect(runScript).toContain('wait_for_preview_release');
    expect(runScript).toContain('medentry_report_status_is_success');
    expect(runScript).toContain('.properties.role = {"type": "string", "enum": [$role]}');
    expect(runScript).toContain('QUESTION_DATA_SANDBOX_PROFILE');
    expect(readFileSync(helper, 'utf8')).toContain('(deny file-write*)');
    expect(statusScript).toContain('(deny file-write*)');
    expect(statusScript).toContain('GIT_OPTIONAL_LOCKS=0');
    expect(stopScript).not.toMatch(/pkill|killall/);
    expect(runScript).toContain('.questionSource == "synthetic-fixtures"');
    expect(runScript).toContain('.runtimeMode == "test"');
    expect(runScript).toContain('.databaseIdentity == $databaseIdentity');
  });
});
