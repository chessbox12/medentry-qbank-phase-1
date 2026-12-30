#!/usr/bin/env bash

set -uo pipefail

PROJECT_ROOT="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
if ! cd "$PROJECT_ROOT"; then
  printf 'run.sh: cannot enter project root: %s\n' "$PROJECT_ROOT" >&2
  exit 1
fi
# shellcheck source=scripts/orchestrator-runtime.sh
source "$PROJECT_ROOT/scripts/orchestrator-runtime.sh"
RUNTIME_DIR="$(medentry_runtime_dir "$PROJECT_ROOT")" || exit 1
LOG_DIR="$RUNTIME_DIR/logs"
REPORT_DIR="$RUNTIME_DIR/reports"
SESSION_DIR="$RUNTIME_DIR/sessions"
PROMPT_DIR="$RUNTIME_DIR/prompts"
SANDBOX_DIR="$RUNTIME_DIR/sandbox"
PID_FILE="$RUNTIME_DIR/run.pid"
LOCK_DIR="$RUNTIME_DIR/run.lock"
STATE_FILE="$RUNTIME_DIR/state.json"
HEARTBEAT_FILE="$RUNTIME_DIR/heartbeat.json"
STOP_FILE="$RUNTIME_DIR/stop.request"
COUNT_FILE="$RUNTIME_DIR/agent-runs.count"
COUNT_LOCK="$RUNTIME_DIR/agent-runs.lock"
CONFIG_FILE="$RUNTIME_DIR/config.env"
STARTED_AT="$(date +%s)"
PREVIEW_DB_PATH="$PROJECT_ROOT/data/e2e.sqlite"
NON_QUESTION_SANDBOX_PROFILE="$SANDBOX_DIR/non-question.sb"
QUESTION_DATA_SANDBOX_PROFILE="$SANDBOX_DIR/question-data.sb"

medentry_prepare_runtime_tree "$RUNTIME_DIR" || {
  printf 'run.sh: refusing unsafe private runtime tree: %s\n' "$RUNTIME_DIR" >&2
  exit 1
}

# Configuration is parsed as allowlisted KEY=value data. It is never executed.
medentry_load_config "$CONFIG_FILE" || exit 1
# Autonomous workers and regression always use synthetic fixtures. Private
# bundle activation is never inherited from a project shell or worker state.
unset MEDENTRY_IMPORTED_BANK_FILES MEDENTRY_TRUSTED_BUNDLE_DIGESTS MEDENTRY_TRUSTED_VALIDATION_DIGESTS
unset PW_REUSE_SERVER

ME_MAX_WORKERS="${ME_MAX_WORKERS:-6}"
ME_MAX_CYCLES="${ME_MAX_CYCLES:-3}"
ME_MAX_RUNTIME_SECONDS="${ME_MAX_RUNTIME_SECONDS:-14400}"
ME_AGENT_TIMEOUT_SECONDS="${ME_AGENT_TIMEOUT_SECONDS:-1800}"
ME_REGRESSION_TIMEOUT_SECONDS="${ME_REGRESSION_TIMEOUT_SECONDS:-1800}"
ME_MAX_RETRIES="${ME_MAX_RETRIES:-2}"
ME_RETRY_BASE_SECONDS="${ME_RETRY_BASE_SECONDS:-30}"
ME_RATE_LIMIT_COOLDOWN_SECONDS="${ME_RATE_LIMIT_COOLDOWN_SECONDS:-120}"
ME_MAX_AGENT_RUNS="${ME_MAX_AGENT_RUNS:-21}"
ME_ROLE_OFFSET="${ME_ROLE_OFFSET:-0}"
ME_RUN_REGRESSION="${ME_RUN_REGRESSION:-1}"
ME_START_PREVIEW="${ME_START_PREVIEW:-1}"
ME_CODEX_MODEL="${ME_CODEX_MODEL:-}"
ME_DRY_RUN="${ME_DRY_RUN:-0}"

ROLES=(reference practice questions review mocks qa question_data sidebar)
WORKER_PIDS=()
WORKER_FINGERPRINTS=()
PREVIEW_PID=""
PREVIEW_FINGERPRINT=""
PREVIEW_API_PID=""
PREVIEW_API_FINGERPRINT=""
PREVIEW_WEB_PID=""
PREVIEW_WEB_FINGERPRINT=""
INTEGRATOR_PID=""
INTEGRATOR_FINGERPRINT=""
HEARTBEAT_PID=""
HEARTBEAT_FINGERPRINT=""
RUNTIME_WATCHDOG_PID=""
RUNTIME_WATCHDOG_FINGERPRINT=""
REGRESSION_PID=""
REGRESSION_FINGERPRINT=""
REGRESSION_WATCHDOG_PID=""
REGRESSION_WATCHDOG_FINGERPRINT=""
CURRENT_CYCLE=0
CURRENT_PHASE="initialising"
LAST_ERROR=""
STOPPING=0
RUN_FAILED=0

fail() {
  printf 'run.sh: %s\n' "$*" >&2
  exit 1
}

safe_runtime_target() {
  medentry_assert_safe_runtime_target "$RUNTIME_DIR" "$1" || fail "unsafe private runtime target: $1"
}

PRIVATE_IMPORT_ROOT="$(medentry_private_import_root "$PROJECT_ROOT")" || fail "private question data boundary is unsafe"

canonical_directory() {
  local path="$1"
  [[ -d "$path" && ! -L "$path" ]] || return 1
  (CDPATH= cd -- "$path" && pwd -P)
}

# The Codex process itself persists resumable sessions beneath CODEX_HOME and
# tools legitimately use the host temporary directory. Both paths are explicit
# native-sandbox write grants; all other writes outside this project and the
# trusted runtime stay denied.
CODEX_STATE_ROOT="$(canonical_directory "${CODEX_HOME:-$HOME/.codex}")" || fail "Codex state directory is unavailable or unsafe"
TEMP_WRITE_ROOT="$(canonical_directory "${TMPDIR:-/tmp}")" || fail "temporary directory is unavailable or unsafe"

require_positive_integer() {
  local name="$1" value="$2"
  [[ "$value" =~ ^[0-9]+$ ]] && (( value > 0 )) || fail "$name must be a positive integer (received: $value)"
}

require_nonnegative_integer() {
  local name="$1" value="$2"
  [[ "$value" =~ ^[0-9]+$ ]] || fail "$name must be a non-negative integer (received: $value)"
}

require_positive_integer ME_MAX_WORKERS "$ME_MAX_WORKERS"
require_positive_integer ME_MAX_CYCLES "$ME_MAX_CYCLES"
require_positive_integer ME_MAX_RUNTIME_SECONDS "$ME_MAX_RUNTIME_SECONDS"
require_positive_integer ME_AGENT_TIMEOUT_SECONDS "$ME_AGENT_TIMEOUT_SECONDS"
require_positive_integer ME_REGRESSION_TIMEOUT_SECONDS "$ME_REGRESSION_TIMEOUT_SECONDS"
require_nonnegative_integer ME_MAX_RETRIES "$ME_MAX_RETRIES"
require_positive_integer ME_RETRY_BASE_SECONDS "$ME_RETRY_BASE_SECONDS"
require_positive_integer ME_RATE_LIMIT_COOLDOWN_SECONDS "$ME_RATE_LIMIT_COOLDOWN_SECONDS"
require_positive_integer ME_MAX_AGENT_RUNS "$ME_MAX_AGENT_RUNS"
require_nonnegative_integer ME_ROLE_OFFSET "$ME_ROLE_OFFSET"
(( ME_MAX_WORKERS <= 6 )) || fail "ME_MAX_WORKERS cannot exceed 6"

command -v codex >/dev/null 2>&1 || fail "Codex CLI is not installed"
command -v node >/dev/null 2>&1 || fail "Node.js is not installed"
command -v npm >/dev/null 2>&1 || fail "npm is not installed"
command -v jq >/dev/null 2>&1 || fail "jq is not installed"
command -v lsof >/dev/null 2>&1 || fail "lsof is required for safe localhost listener verification"
command -v shasum >/dev/null 2>&1 || fail "shasum is required for preview database identity verification"

PREVIEW_DB_ID="$(printf '%s' "$PREVIEW_DB_PATH" | shasum -a 256 | awk '{print $1}')"
[[ "$PREVIEW_DB_ID" =~ ^[a-f0-9]{64}$ ]] || fail "could not compute preview database identity"

CODEX_VERSION="$(codex --version 2>/dev/null | awk '{print $2}')"
[[ -n "$CODEX_VERSION" ]] || fail "Unable to determine Codex CLI version"

safe_runtime_target "$PID_FILE"
SUPERVISOR_FINGERPRINT="$(medentry_process_fingerprint "$$")" || fail "cannot verify process identity in this environment, no supervisor was started"
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  [[ -d "$LOCK_DIR" && ! -L "$LOCK_DIR" ]] || fail "private supervisor runtime is not writable"
  [[ -f "$PID_FILE" ]] || fail "lock owner is starting or missing, refusing to race startup"
  read -r existing_pid existing_fingerprint < "$PID_FILE" || fail "incomplete lock owner identity"
  if medentry_process_matches "${existing_pid:-}" "${existing_fingerprint:-}"; then
    fail "an orchestrator is already running with PID $existing_pid"
  fi
  if [[ "$existing_pid" =~ ^[0-9]+$ ]] && kill -0 "$existing_pid" 2>/dev/null; then
    fail "cannot verify the live owner of the existing lock"
  fi
  rmdir "$LOCK_DIR" 2>/dev/null || fail "orchestrator lock exists and cannot be recovered"
  mkdir "$LOCK_DIR" 2>/dev/null || fail "could not acquire orchestrator lock"
fi

# A previous supervisor can be terminated in the very small window while the
# run counter lock is held. The repository-level lock above proves that no
# other supervisor can currently own this empty mutex directory.
if [[ -d "$COUNT_LOCK" ]] && ! rmdir "$COUNT_LOCK" 2>/dev/null; then
  fail "stale agent-run counter lock cannot be recovered"
fi

for target in "$PID_FILE" "$STOP_FILE" "$COUNT_FILE" "$RUNTIME_DIR/workers.pids" "$STATE_FILE" "$HEARTBEAT_FILE"; do safe_runtime_target "$target"; done
printf '%s %s\n' "$$" "$SUPERVISOR_FINGERPRINT" > "$PID_FILE"
rm -f "$STOP_FILE"
for role in "${ROLES[@]}" integrator; do
  for target in "$SESSION_DIR/$role.id.pid" "$SESSION_DIR/$role.watchdog.pid"; do
    safe_runtime_target "$target"
    rm -f "$target"
  done
done
printf '0\n' > "$COUNT_FILE"
: > "$RUNTIME_DIR/workers.pids"

json_escape() {
  printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g; s/[[:cntrl:]]/ /g'
}

write_state() {
  local status="${1:-running}" now elapsed count tmp
  now="$(date +%s)"
  elapsed=$((now - STARTED_AT))
  count="$(sed -n '1p' "$COUNT_FILE" 2>/dev/null || printf '0')"
  tmp="$STATE_FILE.tmp.$$"
  safe_runtime_target "$tmp"
  safe_runtime_target "$STATE_FILE"
  printf '{\n  "status": "%s",\n  "pid": %s,\n  "codexVersion": "%s",\n  "cycle": %s,\n  "phase": "%s",\n  "agentRuns": %s,\n  "maxAgentRuns": %s,\n  "maxWorkers": %s,\n  "maxCycles": %s,\n  "maxRuntimeSeconds": %s,\n  "agentTimeoutSeconds": %s,\n  "regressionTimeoutSeconds": %s,\n  "maxRetries": %s,\n  "roleCount": %s,\n  "roleOffset": %s,\n  "startedAtEpoch": %s,\n  "heartbeatEpoch": %s,\n  "elapsedSeconds": %s,\n  "lastError": "%s",\n  "logDirectory": "%s"\n}\n' \
    "$status" "$$" "$(json_escape "$CODEX_VERSION")" "$CURRENT_CYCLE" "$(json_escape "$CURRENT_PHASE")" \
    "${count:-0}" "$ME_MAX_AGENT_RUNS" "$ME_MAX_WORKERS" "$ME_MAX_CYCLES" "$ME_MAX_RUNTIME_SECONDS" \
    "$ME_AGENT_TIMEOUT_SECONDS" "$ME_REGRESSION_TIMEOUT_SECONDS" "$ME_MAX_RETRIES" "${#ROLES[@]}" "$ME_ROLE_OFFSET" \
    "$STARTED_AT" "$now" "$elapsed" "$(json_escape "$LAST_ERROR")" "$(json_escape "$LOG_DIR")" > "$tmp"
  mv "$tmp" "$STATE_FILE"
}

# Background watchdogs must not retain their `sleep` child after the owning
# process finishes. A plain `kill` of a shell that is waiting on `sleep` can
# leave the child alive until the full timeout, making every completed worker
# pay its timeout budget during cleanup.
interruptible_sleep() {
  local duration="$1" sleeper_pid="" rc=0
  sleep "$duration" &
  sleeper_pid=$!
  trap 'kill -TERM "$sleeper_pid" 2>/dev/null || true; wait "$sleeper_pid" 2>/dev/null || true; exit 0' TERM INT HUP
  wait "$sleeper_pid" || rc=$?
  trap - TERM INT HUP
  return "$rc"
}

start_heartbeat() {
  local orchestrator_pid="$$" orchestrator_fingerprint="$SUPERVISOR_FINGERPRINT"
  safe_runtime_target "$HEARTBEAT_FILE"
  (
    while medentry_process_matches "$orchestrator_pid" "$orchestrator_fingerprint"; do
      interruptible_sleep 30 || exit 0
      medentry_process_matches "$orchestrator_pid" "$orchestrator_fingerprint" || exit 0
      local now tmp count
      now="$(date +%s)"
      count="$(sed -n '1p' "$COUNT_FILE" 2>/dev/null || printf '0')"
      [[ "$count" =~ ^[0-9]+$ ]] || count=0
      tmp="$HEARTBEAT_FILE.tmp.$orchestrator_pid"
      printf '{"pid":%s,"heartbeatEpoch":%s,"elapsedSeconds":%s,"agentRuns":%s}\n' \
        "$orchestrator_pid" "$now" "$((now - STARTED_AT))" "$count" > "$tmp"
      mv "$tmp" "$HEARTBEAT_FILE"
    done
  ) >/dev/null 2>&1 &
  HEARTBEAT_PID=$!
  HEARTBEAT_FINGERPRINT="$(medentry_process_fingerprint "$HEARTBEAT_PID" 2>/dev/null || true)"
}

start_runtime_watchdog() {
  local orchestrator_pid="$$" orchestrator_fingerprint="$SUPERVISOR_FINGERPRINT"
  safe_runtime_target "$STOP_FILE"
  (
    interruptible_sleep "$ME_MAX_RUNTIME_SECONDS" || exit 0
    if medentry_process_matches "$orchestrator_pid" "$orchestrator_fingerprint"; then
      printf 'requestedAt=%s\nreason=maximum-runtime\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" > "$STOP_FILE"
      kill -TERM "$orchestrator_pid" 2>/dev/null || true
    fi
  ) >/dev/null 2>&1 &
  RUNTIME_WATCHDOG_PID=$!
  RUNTIME_WATCHDOG_FINGERPRINT="$(medentry_process_fingerprint "$RUNTIME_WATCHDOG_PID" 2>/dev/null || true)"
}

valid_session_id() {
  [[ "${1:-}" =~ ^[[:xdigit:]]{8}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{12}$ ]]
}

save_session_id() {
  local events="$1" session_file="$2" session_id
  [[ -f "$events" ]] || return 0
  session_id="$(jq -r 'select(.type == "thread.started") | .thread_id' "$events" 2>/dev/null | head -n 1)"
  if valid_session_id "$session_id"; then
    safe_runtime_target "$session_file"
    printf '%s\n' "$session_id" > "$session_file"
  fi
}

save_all_session_ids() {
  local role events
  for role in "${ROLES[@]}" integrator; do
    events="$(ls -t "$LOG_DIR"/cycle-*-$role.jsonl 2>/dev/null | head -n 1 || true)"
    [[ -n "$events" ]] && save_session_id "$events" "$SESSION_DIR/$role.id"
  done
}

stop_recorded_process() {
  local pid="${1:-}" fingerprint="${2:-}"
  if medentry_process_matches "$pid" "$fingerprint"; then
    kill -TERM "$pid" 2>/dev/null || true
  fi
}

cleanup() {
  local exit_code=$?
  # The same handler is registered for signals and EXIT. Disarm it before
  # checkpointing so a signal-time `exit` cannot invoke cleanup a second time.
  trap - EXIT INT TERM HUP
  if (( STOPPING == 0 )); then STOPPING=1; fi
  CURRENT_PHASE="stopping"
  write_state "stopping"
  local pid fingerprint role index
  stop_recorded_process "$HEARTBEAT_PID" "$HEARTBEAT_FINGERPRINT"
  stop_recorded_process "$RUNTIME_WATCHDOG_PID" "$RUNTIME_WATCHDOG_FINGERPRINT"
  stop_recorded_process "$REGRESSION_WATCHDOG_PID" "$REGRESSION_WATCHDOG_FINGERPRINT"
  stop_recorded_process "$REGRESSION_PID" "$REGRESSION_FINGERPRINT"
  save_all_session_ids
  for index in "${!WORKER_PIDS[@]}"; do
    stop_recorded_process "${WORKER_PIDS[$index]}" "${WORKER_FINGERPRINTS[$index]:-}"
  done
  stop_recorded_process "$INTEGRATOR_PID" "$INTEGRATOR_FINGERPRINT"
  stop_recorded_process "$PREVIEW_API_PID" "$PREVIEW_API_FINGERPRINT"
  stop_recorded_process "$PREVIEW_WEB_PID" "$PREVIEW_WEB_FINGERPRINT"
  stop_recorded_process "$PREVIEW_PID" "$PREVIEW_FINGERPRINT"
  for role in "${ROLES[@]}" integrator; do
    for pid_file in "$SESSION_DIR/$role.id.pid" "$SESSION_DIR/$role.watchdog.pid"; do
      [[ -f "$pid_file" && ! -L "$pid_file" ]] || continue
      read -r pid fingerprint < "$pid_file" 2>/dev/null || true
      stop_recorded_process "${pid:-}" "${fingerprint:-}"
    done
  done
  if [[ -n "$HEARTBEAT_PID" ]]; then wait "$HEARTBEAT_PID" 2>/dev/null || true; fi
  if [[ -n "$RUNTIME_WATCHDOG_PID" ]]; then wait "$RUNTIME_WATCHDOG_PID" 2>/dev/null || true; fi
  for pid in "${WORKER_PIDS[@]:-}"; do wait "$pid" 2>/dev/null || true; done
  if [[ -n "$INTEGRATOR_PID" ]]; then wait "$INTEGRATOR_PID" 2>/dev/null || true; fi
  if [[ -n "$PREVIEW_PID" ]]; then wait "$PREVIEW_PID" 2>/dev/null || true; fi
  rm -f "$PID_FILE" "$HEARTBEAT_FILE"
  for role in "${ROLES[@]}" integrator; do
    rm -f "$SESSION_DIR/$role.id.pid" "$SESSION_DIR/$role.watchdog.pid"
  done
  rmdir "$COUNT_LOCK" 2>/dev/null || true
  rmdir "$LOCK_DIR" 2>/dev/null || true
  CURRENT_PHASE="stopped"
  write_state "$([[ $exit_code -eq 0 ]] && printf 'completed' || printf 'failed')"
  exit "$exit_code"
}
trap cleanup EXIT INT TERM HUP

# The Codex CLI workspace sandbox controls writes but has no path-level read
# denial in this installed version. Stack a native macOS sandbox around every
# worker so private imports can remain present: question_data receives
# read-only access, while every other role (including integrator) receives no
# read or write access. The helper validates both generated policies against a
# synthetic runtime canary and fails closed on unsupported hosts.
medentry_write_role_sandbox_profile "$RUNTIME_DIR" "$NON_QUESTION_SANDBOX_PROFILE" "$PRIVATE_IMPORT_ROOT" non_question \
  "$PROJECT_ROOT" "$CODEX_STATE_ROOT" "$TEMP_WRITE_ROOT" \
  || fail "could not establish non-question private-data isolation"
medentry_write_role_sandbox_profile "$RUNTIME_DIR" "$QUESTION_DATA_SANDBOX_PROFILE" "$PRIVATE_IMPORT_ROOT" question_data \
  "$PROJECT_ROOT" "$CODEX_STATE_ROOT" "$TEMP_WRITE_ROOT" \
  || fail "could not establish question-data read-only isolation"

should_stop() {
  local now
  [[ -f "$STOP_FILE" ]] && return 0
  now="$(date +%s)"
  (( now - STARTED_AT >= ME_MAX_RUNTIME_SECONDS )) && return 0
  return 1
}

reserve_agent_run() {
  local count
  while ! mkdir "$COUNT_LOCK" 2>/dev/null; do
    sleep 1
    should_stop && return 1
  done
  count="$(sed -n '1p' "$COUNT_FILE" 2>/dev/null || printf '0')"
  [[ "$count" =~ ^[0-9]+$ ]] || count=0
  if (( count >= ME_MAX_AGENT_RUNS )); then
    rmdir "$COUNT_LOCK" 2>/dev/null || true
    return 1
  fi
  count=$((count + 1))
  safe_runtime_target "$COUNT_FILE"
  printf '%s\n' "$count" > "$COUNT_FILE"
  rmdir "$COUNT_LOCK" 2>/dev/null || true
  return 0
}

wait_for_health() {
  local attempts=0
  while (( attempts < 30 )); do
    if expected_api_healthy && expected_web_healthy; then return 0; fi
    sleep 1
    attempts=$((attempts + 1))
  done
  return 1
}

expected_api_healthy() {
  project_listener_is_expected 4173 api \
    && curl --connect-timeout 1 --max-time 2 -fsS http://127.0.0.1:4173/api/health 2>/dev/null \
      | jq -e --arg databaseIdentity "$PREVIEW_DB_ID" '
        .ok == true
        and (.bankVersion | type == "string" and length > 0)
        and .questionSource == "synthetic-fixtures"
        and .runtimeMode == "test"
        and .databaseIdentity == $databaseIdentity
      ' >/dev/null 2>&1
}

expected_web_healthy() {
  project_listener_is_expected 5173 web \
    && curl --connect-timeout 1 --max-time 2 -fsS http://127.0.0.1:5173/ 2>/dev/null \
      | grep -Fq '<title>MedEntry</title>'
}

project_listener_is_expected() {
  local port="$1" service="$2" pid process_cwd command_line found=0
  while IFS= read -r pid; do
    [[ "$pid" =~ ^[0-9]+$ ]] || continue
    found=1
    process_cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n 1)"
    [[ "$process_cwd" == "$PROJECT_ROOT" ]] || return 1
    command_line="$(ps -p "$pid" -o command= 2>/dev/null || true)"
    if [[ "$service" == "api" ]]; then
      [[ "$command_line" == *"server/index.ts"* ]] || return 1
      lsof -a -p "$pid" -Fn -- "$PREVIEW_DB_PATH" 2>/dev/null | grep -Fxq "n$PREVIEW_DB_PATH" || return 1
    else
      [[ "$command_line" == *"vite"* && "$command_line" == *"--host 127.0.0.1"* ]] || return 1
    fi
  done < <(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null | sort -u)
  (( found == 1 ))
}

single_listener_pid() {
  local port="$1" listeners
  listeners="$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null | sort -u)"
  [[ "$listeners" =~ ^[0-9]+$ ]] || return 1
  printf '%s\n' "$listeners"
}

capture_owned_preview_listeners() {
  project_listener_is_expected 4173 api || return 1
  project_listener_is_expected 5173 web || return 1
  PREVIEW_API_PID="$(single_listener_pid 4173)" || return 1
  PREVIEW_WEB_PID="$(single_listener_pid 5173)" || return 1
  PREVIEW_API_FINGERPRINT="$(medentry_process_fingerprint "$PREVIEW_API_PID")" || return 1
  PREVIEW_WEB_FINGERPRINT="$(medentry_process_fingerprint "$PREVIEW_WEB_PID")" || return 1
}

wait_for_preview_release() {
  local attempts=0
  while (( attempts < 40 )); do
    if ! lsof -nP -iTCP:4173 -sTCP:LISTEN -t >/dev/null 2>&1 \
      && ! lsof -nP -iTCP:5173 -sTCP:LISTEN -t >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.25
    attempts=$((attempts + 1))
  done
  return 1
}

start_preview() {
  local api_healthy=0 web_healthy=0 api_responding=0 web_responding=0
  (( ME_DRY_RUN == 0 )) || return 0
  (( ME_START_PREVIEW == 1 )) || return 0
  expected_api_healthy && api_healthy=1
  expected_web_healthy && web_healthy=1
  if (( api_healthy == 1 && web_healthy == 1 )); then
    if [[ -n "$PREVIEW_PID" ]] && medentry_process_matches "$PREVIEW_PID" "$PREVIEW_FINGERPRINT"; then
      printf 'Using this supervisor’s verified localhost preview.\n'
      export PW_REUSE_SERVER=1
      return 0
    fi
    LAST_ERROR="verified localhost preview is externally owned; stop it before running the autonomous supervisor so regression cannot reuse stale code"
    return 1
  fi
  curl --connect-timeout 1 --max-time 2 -sS -o /dev/null http://127.0.0.1:4173/api/health 2>/dev/null && api_responding=1
  curl --connect-timeout 1 --max-time 2 -sS -o /dev/null http://127.0.0.1:5173/ 2>/dev/null && web_responding=1
  if (( api_responding == 1 || web_responding == 1 )); then
    LAST_ERROR="localhost preview ports are occupied by a partial or unexpected service; both expected MedEntry endpoints must be healthy or stopped"
    return 1
  fi
  printf 'Starting isolated localhost preview…\n'
  safe_runtime_target "$LOG_DIR/preview.log"
  (
    cd "$PROJECT_ROOT" || exit 1
    unset MEDENTRY_IMPORTED_BANK_FILES MEDENTRY_TRUSTED_BUNDLE_DIGESTS MEDENTRY_TRUSTED_VALIDATION_DIGESTS
    exec env NODE_ENV=test MEDENTRY_DB_PATH="$PREVIEW_DB_PATH" "$PROJECT_ROOT/node_modules/.bin/concurrently" -k -n api,web -c blue,red \
      "node --import tsx server/index.ts" "\"$PROJECT_ROOT/node_modules/.bin/vite\" --host 127.0.0.1"
  ) > "$LOG_DIR/preview.log" 2>&1 &
  PREVIEW_PID=$!
  PREVIEW_FINGERPRINT="$(medentry_process_fingerprint "$PREVIEW_PID" 2>/dev/null || true)"
  if ! wait_for_health; then
    LAST_ERROR="localhost preview did not become healthy"
    return 1
  fi
  if ! capture_owned_preview_listeners; then
    LAST_ERROR="localhost preview listeners could not be identity-bound to this repository"
    stop_owned_preview >/dev/null 2>&1 || true
    return 1
  fi
  export PW_REUSE_SERVER=1
  return 0
}

stop_owned_preview() {
  if [[ -n "$PREVIEW_PID" ]]; then
    stop_recorded_process "$PREVIEW_API_PID" "$PREVIEW_API_FINGERPRINT"
    stop_recorded_process "$PREVIEW_WEB_PID" "$PREVIEW_WEB_FINGERPRINT"
    stop_recorded_process "$PREVIEW_PID" "$PREVIEW_FINGERPRINT"
    wait "$PREVIEW_PID" 2>/dev/null || true
  fi
  PREVIEW_PID=""
  PREVIEW_FINGERPRINT=""
  PREVIEW_API_PID=""
  PREVIEW_API_FINGERPRINT=""
  PREVIEW_WEB_PID=""
  PREVIEW_WEB_FINGERPRINT=""
  unset PW_REUSE_SERVER
  if ! wait_for_preview_release; then
    LAST_ERROR="owned localhost preview did not release ports 4173 and 5173"
    return 1
  fi
}

build_prompt() {
  local role="$1" cycle="$2" prompt_path="$3"
  safe_runtime_target "$prompt_path"
  {
    printf '# Autonomous cycle %s — %s\n\n' "$cycle" "$role"
    printf 'Read AGENTS.md, status output, persistent trackers and your checkpoint before acting. '
    printf 'Continue the highest-priority evidenced item for your role. Preserve all unrelated changes.\n\n'
    cat "$PROJECT_ROOT/orchestration/roles/$role.md"
    printf '\n\nGlobal constraints:\n'
    printf -- '- Stay strictly inside the writable paths listed above.\n'
    printf -- '- Do not commit, push, deploy, expose credentials or consume an official mock.\n'
    printf -- '- In this shared Phase 1 run, only question_data has operating-system read access to data/imported; every other role is denied read and write access.\n'
    printf -- '- question_data may inspect authorised candidates read-only but must not copy proprietary content into tracked files, prompts, reports or logs. No shared-run role may create or modify data/imported outputs.\n'
    printf -- '- Do not run the complete regression gate; the sequential integrator owns it.\n'
    printf -- '- Do not execute Playwright or mutate shared test runtime state; author/list focused tests and let the integrator run them.\n'
    printf -- '- Update your checkpoint with evidence, tests, remaining work and a precise restart point.\n'
    printf -- '- Set the final structured report role to exactly `%s`.\n' "$role"
    printf -- '- Your final response must satisfy orchestration/report.schema.json.\n'
  } > "$prompt_path"
}

run_codex_with_timeout() {
  local timeout_seconds="$1" events="$2" errors="$3" report="$4" prompt="$5" session_file="$6" expected_role="$7"
  local agent_pid agent_fingerprint watchdog_pid watchdog_fingerprint rc session_id invalid_session_id=0 sandbox_profile
  local role_schema role_schema_tmp report_status
  local command=()
  local launch_command=()
  role_schema="$PROMPT_DIR/$expected_role.report.schema.json"
  role_schema_tmp="$role_schema.tmp.$$"
  safe_runtime_target "$role_schema"
  safe_runtime_target "$role_schema_tmp"
  jq --arg role "$expected_role" '.properties.role = {"type": "string", "enum": [$role]}' \
    "$PROJECT_ROOT/orchestration/report.schema.json" > "$role_schema_tmp" || return 1
  mv "$role_schema_tmp" "$role_schema"

  # Preserve both role isolation and the workspace boundary. Hosts that
  # cannot nest these policies must use the managed controller instead.
  command=(codex --ask-for-approval never --sandbox workspace-write --config 'approval_policy="never"' exec --no-subagents -C "$PROJECT_ROOT" --json --output-schema "$role_schema" -o "$report")
  if [[ -n "$ME_CODEX_MODEL" ]]; then command+=(--model "$ME_CODEX_MODEL"); fi

  if [[ -s "$session_file" ]]; then
    session_id="$(sed -n '1p' "$session_file")"
    if valid_session_id "$session_id"; then
      command=(codex --ask-for-approval never --sandbox workspace-write --config 'approval_policy="never"' exec resume --json --output-schema "$role_schema" -o "$report")
      if [[ -n "$ME_CODEX_MODEL" ]]; then command+=(--model "$ME_CODEX_MODEL"); fi
      command+=("$session_id")
    else
      invalid_session_id=1
    fi
  fi

  if (( ME_DRY_RUN == 1 )); then
    safe_runtime_target "$events"
    safe_runtime_target "$report"
    printf '{"type":"orchestrator.dry_run","role":"%s"}\n' "$(basename "$session_file" .id)" > "$events"
    printf '{"role":"%s","status":"completed","summary":"dry run","filesChanged":[],"testsRun":[],"blockers":[],"queueRecommendations":[]}\n' "$(basename "$session_file" .id)" > "$report"
    return 0
  fi

  if [[ "$expected_role" == 'question_data' ]]; then
    sandbox_profile="$QUESTION_DATA_SANDBOX_PROFILE"
  else
    sandbox_profile="$NON_QUESTION_SANDBOX_PROFILE"
  fi
  launch_command=(/usr/bin/sandbox-exec -f "$sandbox_profile" \
    -D "PRIVATE_ROOT=$PRIVATE_IMPORT_ROOT" -D "PROJECT_ROOT=$PROJECT_ROOT" -D "RUNTIME_ROOT=$RUNTIME_DIR" \
    -D "CODEX_ROOT=$CODEX_STATE_ROOT" -D "TEMP_ROOT=$TEMP_WRITE_ROOT" "${command[@]}")

  for runtime_target in "$events" "$errors" "$report" "$session_file.pid" "$session_file.watchdog.pid"; do safe_runtime_target "$runtime_target"; done
  : > "$events"
  : > "$errors"
  if (( invalid_session_id == 1 )); then
    printf 'Ignoring invalid saved session id for role %s; starting a bounded new session.\n' "$expected_role" >> "$errors"
  fi
  rm -f "$report"
  "${launch_command[@]}" - < "$prompt" > "$events" 2> "$errors" &
  agent_pid=$!
  agent_fingerprint="$(medentry_process_fingerprint "$agent_pid")" || return 1
  printf '%s %s\n' "$agent_pid" "$agent_fingerprint" > "$session_file.pid"
  (
    interruptible_sleep "$timeout_seconds" || exit 0
    if medentry_process_matches "$agent_pid" "$agent_fingerprint"; then
      printf 'Agent timed out after %s seconds.\n' "$timeout_seconds" >> "$errors"
      kill -TERM "$agent_pid" 2>/dev/null || true
      interruptible_sleep 5 || exit 0
      if medentry_process_matches "$agent_pid" "$agent_fingerprint"; then kill -KILL "$agent_pid" 2>/dev/null || true; fi
    fi
  ) >/dev/null 2>&1 &
  watchdog_pid=$!
  watchdog_fingerprint="$(medentry_process_fingerprint "$watchdog_pid")" || return 1
  printf '%s %s\n' "$watchdog_pid" "$watchdog_fingerprint" > "$session_file.watchdog.pid"
  wait "$agent_pid"
  rc=$?
  stop_recorded_process "$watchdog_pid" "$watchdog_fingerprint"
  wait "$watchdog_pid" 2>/dev/null || true
  rm -f "$session_file.pid" "$session_file.watchdog.pid"
  # A deleted thread cannot be resumed. Keep ordinary network and quota
  # failures on the existing thread and charge replacements to the same cap.
  if (( rc != 0 )) && [[ -n "${session_id:-}" ]] &&
    grep -Eqi '(thread|session|rollout) (not found|does not exist)|no (saved )?(thread|session|rollout) found' "$errors" "$events"; then
    safe_runtime_target "$session_file"
    rm -f "$session_file"
    return "$rc"
  fi
  save_session_id "$events" "$session_file"
  if (( rc == 0 )) && ! jq -e --arg role "$expected_role" '
    type == "object"
    and .role == $role
    and (.status == "completed" or .status == "partial" or .status == "blocked" or .status == "failed")
    and (.summary | type == "string")
    and (.filesChanged | type == "array" and all(.[]; type == "string"))
    and (.testsRun | type == "array" and all(.[]; type == "string"))
    and (.blockers | type == "array" and all(.[]; type == "string"))
    and (.queueRecommendations | type == "array" and all(.[]; type == "string"))
  ' "$report" >/dev/null 2>&1; then
    printf 'Agent produced a missing or invalid structured report for role %s.\n' "$expected_role" >> "$errors"
    rc=1
  elif (( rc == 0 )); then
    report_status="$(jq -r '.status // "failed"' "$report" 2>/dev/null)"
    if ! medentry_report_status_is_success "$report_status"; then
      printf 'Agent reported %s status for role %s; this attempt is not successful.\n' "$report_status" "$expected_role" >> "$errors"
      rc=1
    fi
  fi
  return "$rc"
}

run_role() {
  local role="$1" cycle="$2" cycle_dir prompt events errors report session_file attempt rc delay
  cycle_dir="$REPORT_DIR/cycle-$cycle"
  medentry_assert_safe_runtime_directory "$RUNTIME_DIR" "$cycle_dir" || return 1
  prompt="$PROMPT_DIR/cycle-$cycle-$role.md"
  events="$LOG_DIR/cycle-$cycle-$role.jsonl"
  errors="$LOG_DIR/cycle-$cycle-$role.stderr.log"
  report="$cycle_dir/$role.json"
  session_file="$SESSION_DIR/$role.id"
  build_prompt "$role" "$cycle" "$prompt"
  attempt=0
  rc=1
  while (( attempt <= ME_MAX_RETRIES )); do
    should_stop && return 2
    reserve_agent_run || return 3
    attempt=$((attempt + 1))
    printf '[cycle %s] %s attempt %s\n' "$cycle" "$role" "$attempt"
    run_codex_with_timeout "$ME_AGENT_TIMEOUT_SECONDS" "$events" "$errors" "$report" "$prompt" "$session_file" "$role"
    rc=$?
    (( rc == 0 )) && return 0
    (( attempt > ME_MAX_RETRIES )) && break
    if grep -Eqi '429|rate[ -]?limit|too many requests' "$events" "$errors" 2>/dev/null; then
      delay="$ME_RATE_LIMIT_COOLDOWN_SECONDS"
    else
      delay=$((ME_RETRY_BASE_SECONDS * attempt))
    fi
    printf '[cycle %s] %s failed; retrying in %ss\n' "$cycle" "$role" "$delay"
    sleep "$delay"
  done
  return "$rc"
}

run_integrator() {
  local cycle="$1" prompt events errors report session_file role worker_report attempt rc delay
  prompt="$PROMPT_DIR/cycle-$cycle-integrator.md"
  events="$LOG_DIR/cycle-$cycle-integrator.jsonl"
  errors="$LOG_DIR/cycle-$cycle-integrator.stderr.log"
  report="$REPORT_DIR/cycle-$cycle/integrator.json"
  session_file="$SESSION_DIR/integrator.id"
  safe_runtime_target "$prompt"
  {
    printf '# Sequential integration for autonomous cycle %s\n\n' "$cycle"
    cat "$PROJECT_ROOT/orchestration/roles/integrator.md"
    printf '\nYour final structured report role must be exactly `integrator`.\n'
    printf '\nThe supervisor-validated worker reports are embedded below from the private trusted runtime. '
    printf 'Do not read or trust any project-root .orchestrator files. Preserve unrelated user changes.\n'
    for role in "${LAUNCHED_ROLES[@]}"; do
      worker_report="$REPORT_DIR/cycle-$cycle/$role.json"
      printf '\n## Trusted %s report\n\n```json\n' "$role"
      cat "$worker_report"
      printf '\n```\n'
    done
  } > "$prompt"
  attempt=0
  rc=1
  while (( attempt <= ME_MAX_RETRIES )); do
    should_stop && return 2
    reserve_agent_run || return 3
    attempt=$((attempt + 1))
    printf '[cycle %s] integrator attempt %s\n' "$cycle" "$attempt"
    run_codex_with_timeout "$ME_AGENT_TIMEOUT_SECONDS" "$events" "$errors" "$report" "$prompt" "$session_file" "integrator"
    rc=$?
    (( rc == 0 )) && return 0
    (( attempt > ME_MAX_RETRIES )) && break
    if grep -Eqi '429|rate[ -]?limit|too many requests' "$events" "$errors" 2>/dev/null; then
      delay="$ME_RATE_LIMIT_COOLDOWN_SECONDS"
    else
      delay=$((ME_RETRY_BASE_SECONDS * attempt))
    fi
    printf '[cycle %s] integrator failed; retrying in %ss\n' "$cycle" "$delay"
    sleep "$delay"
  done
  return "$rc"
}

run_regression() {
  local cycle="$1" rc regression_log
  (( ME_RUN_REGRESSION == 1 )) || return 0
  CURRENT_PHASE="regression"
  write_state
  printf '[cycle %s] running functional and visual regression\n' "$cycle"
  # Agent builds can invalidate Vite's dependency cache. Stop only the preview
  # this supervisor owns, then let Playwright launch a clean isolated server.
  if ! stop_owned_preview; then
    [[ -n "$LAST_ERROR" ]] || LAST_ERROR="owned localhost preview could not be stopped safely"
    return 1
  fi
  regression_log="$LOG_DIR/cycle-$cycle-regression.log"
  safe_runtime_target "$regression_log"
  (
    cd "$PROJECT_ROOT" || exit 1
    unset MEDENTRY_IMPORTED_BANK_FILES MEDENTRY_TRUSTED_BUNDLE_DIGESTS MEDENTRY_TRUSTED_VALIDATION_DIGESTS
    npm run test:regression
  ) > "$regression_log" 2>&1 &
  REGRESSION_PID=$!
  # A very fast successful regression can exit before it can be fingerprinted.
  # In that race the PID is still our waitable child, so collect its exact exit
  # status instead of misclassifying the completed gate as a failure.
  if ! REGRESSION_FINGERPRINT="$(medentry_process_fingerprint "$REGRESSION_PID")"; then
    wait "$REGRESSION_PID"
    rc=$?
    REGRESSION_PID=""
    REGRESSION_FINGERPRINT=""
    if (( rc != 0 )); then LAST_ERROR="cycle $cycle regression failed"; fi
    return "$rc"
  fi
  (
    interruptible_sleep "$ME_REGRESSION_TIMEOUT_SECONDS" || exit 0
    if medentry_process_matches "$REGRESSION_PID" "$REGRESSION_FINGERPRINT"; then
      printf 'Regression timed out after %s seconds.\n' "$ME_REGRESSION_TIMEOUT_SECONDS" >> "$regression_log"
      kill -TERM "$REGRESSION_PID" 2>/dev/null || true
      interruptible_sleep 5 || exit 0
      if medentry_process_matches "$REGRESSION_PID" "$REGRESSION_FINGERPRINT"; then kill -KILL "$REGRESSION_PID" 2>/dev/null || true; fi
    fi
  ) >/dev/null 2>&1 &
  REGRESSION_WATCHDOG_PID=$!
  REGRESSION_WATCHDOG_FINGERPRINT="$(medentry_process_fingerprint "$REGRESSION_WATCHDOG_PID")" || return 1
  wait "$REGRESSION_PID"
  rc=$?
  stop_recorded_process "$REGRESSION_WATCHDOG_PID" "$REGRESSION_WATCHDOG_FINGERPRINT"
  wait "$REGRESSION_WATCHDOG_PID" 2>/dev/null || true
  REGRESSION_PID=""
  REGRESSION_FINGERPRINT=""
  REGRESSION_WATCHDOG_PID=""
  REGRESSION_WATCHDOG_FINGERPRINT=""
  if (( rc != 0 )); then LAST_ERROR="cycle $cycle regression failed"; fi
  return "$rc"
}

printf 'MedEntry autonomous supervisor\n'
printf 'Codex CLI: %s | workers: %s | cycles: %s | max runtime: %ss\n' "$CODEX_VERSION" "$ME_MAX_WORKERS" "$ME_MAX_CYCLES" "$ME_MAX_RUNTIME_SECONDS"

CURRENT_PHASE="starting-preview"
write_state
if (( ME_DRY_RUN == 0 )); then
  start_heartbeat
  start_runtime_watchdog
fi
start_preview || fail "$LAST_ERROR"

cycle=1
# Never overwrite reports or logs from a previous invocation. The limit
# applies per bounded invocation, while the role rotation uses the global ID.
while [[ -e "$REPORT_DIR/cycle-$cycle" || -e "$LOG_DIR/cycle-$cycle-ownership.log" ]]; do
  cycle=$((cycle + 1))
done
end_cycle=$((cycle + ME_MAX_CYCLES))
while (( cycle < end_cycle )); do
  should_stop && break
  start_preview || { RUN_FAILED=1; break; }
  CURRENT_CYCLE=$cycle
  CURRENT_PHASE="workers"
  LAST_ERROR=""
  write_state
  safe_runtime_target "$RUNTIME_DIR/ownership-baseline.json"
  safe_runtime_target "$LOG_DIR/cycle-$cycle-ownership.log"
  if ! node "$PROJECT_ROOT/scripts/ownership-guard.mjs" snapshot "$RUNTIME_DIR/ownership-baseline.json" > "$LOG_DIR/cycle-$cycle-ownership.log" 2>&1; then
    LAST_ERROR="could not create cycle $cycle ownership baseline"
    RUN_FAILED=1
    break
  fi
  WORKER_PIDS=()
  WORKER_FINGERPRINTS=()
  LAUNCHED_ROLES=()
  role_count=${#ROLES[@]}
  start_index=$(( (ME_ROLE_OFFSET + ((cycle - 1) * ME_MAX_WORKERS)) % role_count ))
  launched=0
  while (( launched < ME_MAX_WORKERS && launched < role_count )); do
    role_index=$(( (start_index + launched) % role_count ))
    role="${ROLES[$role_index]}"
    run_role "$role" "$cycle" &
    worker_pid=$!
    worker_fingerprint="$(medentry_process_fingerprint "$worker_pid" 2>/dev/null || true)"
    WORKER_PIDS+=("$worker_pid")
    WORKER_FINGERPRINTS+=("$worker_fingerprint")
    LAUNCHED_ROLES+=("$role")
    printf '%s %s %s\n' "$worker_pid" "$worker_fingerprint" "$role" >> "$RUNTIME_DIR/workers.pids"
    launched=$((launched + 1))
  done

  worker_failures=0
  for worker_pid in "${WORKER_PIDS[@]}"; do
    wait "$worker_pid" || worker_failures=$((worker_failures + 1))
  done
  : > "$RUNTIME_DIR/workers.pids"
  WORKER_PIDS=()
  WORKER_FINGERPRINTS=()
  if (( worker_failures > 0 )); then
    LAST_ERROR="$worker_failures worker(s) failed in cycle $cycle"
    RUN_FAILED=1
  fi
  if ! node "$PROJECT_ROOT/scripts/ownership-guard.mjs" check "$RUNTIME_DIR/ownership-baseline.json" >> "$LOG_DIR/cycle-$cycle-ownership.log" 2>&1; then
    LAST_ERROR="worker ownership violation in cycle $cycle"
    RUN_FAILED=1
    break
  fi
  if ! node "$PROJECT_ROOT/scripts/ownership-guard.mjs" check-reports "$RUNTIME_DIR/ownership-baseline.json" "$REPORT_DIR/cycle-$cycle" "${LAUNCHED_ROLES[@]}" >> "$LOG_DIR/cycle-$cycle-ownership.log" 2>&1; then
    LAST_ERROR="worker report ownership violation in cycle $cycle"
    RUN_FAILED=1
    break
  fi
  if (( worker_failures > 0 )); then
    CURRENT_PHASE="checkpointed-with-failures"
    write_state "failed"
    break
  fi

  should_stop && break
  CURRENT_PHASE="integration"
  write_state
  run_integrator "$cycle" &
  INTEGRATOR_PID=$!
  INTEGRATOR_FINGERPRINT="$(medentry_process_fingerprint "$INTEGRATOR_PID" 2>/dev/null || true)"
  integrator_failed=0
  if ! wait "$INTEGRATOR_PID"; then
    LAST_ERROR="integrator failed in cycle $cycle"
    RUN_FAILED=1
    integrator_failed=1
  fi
  INTEGRATOR_PID=""
  INTEGRATOR_FINGERPRINT=""
  if (( integrator_failed > 0 )); then
    CURRENT_PHASE="checkpointed-with-failures"
    write_state "failed"
    break
  fi

  should_stop && break
  if ! run_regression "$cycle"; then
    CURRENT_PHASE="checkpointed-with-failures"
    RUN_FAILED=1
  else
    CURRENT_PHASE="checkpointed"
  fi
  write_state
  cycle=$((cycle + 1))
done

if (( RUN_FAILED > 0 )); then
  CURRENT_PHASE="checkpointed-with-failures"
  write_state "failed"
  exit 1
fi
CURRENT_PHASE="execution-limit-reached"
write_state "checkpointed"
exit 0
