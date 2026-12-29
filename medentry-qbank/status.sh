#!/usr/bin/env bash

# Read-only checkpoint summary for the continuous MedEntry replication project.
set -u

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
# The project lives in a subdirectory of a larger Git worktree. State files are
# intentionally resolved beside this script, while Git commands use -C so the
# nearest enclosing worktree is still discovered automatically.
REPO_ROOT="$SCRIPT_DIR"
# shellcheck source=scripts/orchestrator-runtime.sh
source "$REPO_ROOT/scripts/orchestrator-runtime.sh"
RUNTIME_DIR="$(medentry_runtime_dir "$REPO_ROOT")" || exit 1

# Re-enter once under an operating-system-enforced read-only policy. The
# script also avoids write-capable commands, but this outer gate makes an
# accidental future write fail and makes private candidate reads impossible.
if [[ "${ME_STATUS_READ_ONLY:-0}" != '1' ]]; then
  if [[ "$(uname -s)" != 'Darwin' || ! -x /usr/bin/sandbox-exec ]]; then
    printf 'status.sh: strict read-only status requires macOS sandbox-exec\n' >&2
    exit 1
  fi
  private_root="$REPO_ROOT/data/imported"
  if [[ -L "$REPO_ROOT/data" || -L "$private_root" ]]; then
    printf 'status.sh: unsafe private import symlink; no status files were read\n' >&2
    exit 1
  fi
  medentry_assert_runtime_tree_read_only "$RUNTIME_DIR" || exit 1
  identity_snapshot=""
  if [[ -d "$RUNTIME_DIR" ]]; then
    for identity_file in "$RUNTIME_DIR/run.pid" "$RUNTIME_DIR/workers.pids" "$RUNTIME_DIR/sessions/integrator.id.pid"; do
      [[ -f "$identity_file" ]] || continue
      while read -r identity_pid _; do
        [[ "${identity_pid:-}" =~ ^[0-9]+$ ]] || continue
        identity_fingerprint="$(medentry_process_fingerprint "$identity_pid" 2>/dev/null || true)"
        [[ "$identity_fingerprint" =~ ^[a-f0-9]{64}$ ]] || continue
        identity_snapshot="${identity_snapshot}${identity_pid}:${identity_fingerprint};"
      done < "$identity_file"
    done
  fi
  status_profile='(version 1) (allow default) (deny appleevent-send) (deny file-write*) (allow file-write-data (literal "/dev/null")) (deny file-read* (literal (param "PRIVATE_ROOT")) (subpath (param "PRIVATE_ROOT")))'
  exec /usr/bin/env ME_STATUS_READ_ONLY=1 ME_STATUS_IDENTITIES="$identity_snapshot" GIT_OPTIONAL_LOCKS=0 \
    /usr/bin/sandbox-exec -p "$status_profile" -D "PRIVATE_ROOT=$private_root" /bin/bash "$REPO_ROOT/status.sh" "$@"
fi
unset ME_STATUS_READ_ONLY

status_process_matches() {
  local pid="$1" expected="$2"
  [[ "$pid" =~ ^[0-9]+$ && "$expected" =~ ^[a-f0-9]{64}$ ]] || return 1
  case ";${ME_STATUS_IDENTITIES:-};" in
    *";$pid:$expected;"*) kill -0 "$pid" 2>/dev/null ;;
    *) return 1 ;;
  esac
}

section() {
  printf '\n== %s ==\n' "$1"
}

first_existing_file() {
  local candidate
  for candidate in "$@"; do
    if [[ -f "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

json_backend="none"
if command -v jq >/dev/null 2>&1; then
  json_backend="jq"
elif command -v python3 >/dev/null 2>&1; then
  json_backend="python3"
fi

printf 'MedEntry replication status\n'
printf 'Repository: %s\n' "$REPO_ROOT"
printf 'Generated: %s\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')"

section "Orchestrator"
if ! medentry_assert_runtime_tree_read_only "$RUNTIME_DIR"; then
  printf 'State: unsafe private runtime detected; no runtime files were read\n'
  exit 1
fi
printf 'Private runtime: %s\n' "$RUNTIME_DIR"
pid_source=""
orchestrator_pid=""
orchestrator_fingerprint=""
pid_file="$(first_existing_file "$RUNTIME_DIR/run.pid" 2>/dev/null || true)"
if [[ -n "$pid_file" && ! -L "$pid_file" ]]; then
  read -r orchestrator_pid orchestrator_fingerprint < "$pid_file" 2>/dev/null || true
  pid_source="$pid_file"
fi

if [[ "$orchestrator_pid" =~ ^[0-9]+$ ]]; then
  if status_process_matches "$orchestrator_pid" "$orchestrator_fingerprint"; then
    printf 'PID: %s (running; verified private record: %s)\n' "$orchestrator_pid" "$pid_source"
  elif kill -0 "$orchestrator_pid" 2>/dev/null; then
    printf 'PID: %s (identity mismatch; no process action is authorised)\n' "$orchestrator_pid"
  else
    printf 'PID: %s (stale/not running; source: %s)\n' "$orchestrator_pid" "$pid_source"
  fi
else
  printf 'PID: not recorded\n'
fi

state_file="$(first_existing_file "$RUNTIME_DIR/state.json" 2>/dev/null || true)"
if [[ -n "$state_file" ]]; then
  printf 'State (%s):\n' "${state_file#"$REPO_ROOT"/}"
  if [[ "$state_file" == *.json && "$json_backend" == "jq" ]]; then
    jq -r '
      "  Status: \(.status // "unknown")",
      "  Cycle/phase: \(.cycle // 0) / \(.phase // "unknown")",
      "  Agent runs: \(.agentRuns // 0) / \(.maxAgentRuns // "?")",
      "  Worker/cycle limits: \(.maxWorkers // "?") workers; \(.maxCycles // "?") cycles",
      "  Runtime limit: \(.maxRuntimeSeconds // "?")s",
      "  Timeouts: agent=\(.agentTimeoutSeconds // "?")s; regression=\(.regressionTimeoutSeconds // "?")s",
      "  Retry limit: \(.maxRetries // "?") per role",
      "  Role rotation: \(.roleCount // "?") roles; offset \(.roleOffset // 0)",
      "  Elapsed: \(.elapsedSeconds // 0)s",
      "  Heartbeat epoch: \(.heartbeatEpoch // "unknown")",
      "  Last error: \(if (.lastError // "") == "" then "none" else .lastError end)",
      "  Logs: \(.logDirectory // "private runtime logs")"
    ' "$state_file" 2>/dev/null || sed -n '1,12p' "$state_file" | sed 's/^/  /'
  else
    sed -n '1,12p' "$state_file" | sed 's/^/  /'
  fi
else
  printf 'State: no orchestrator state file present\n'
fi

heartbeat_file="$RUNTIME_DIR/heartbeat.json"
if [[ -f "$heartbeat_file" && "$json_backend" == "jq" ]]; then
  heartbeat_epoch="$(jq -r '.heartbeatEpoch // 0' "$heartbeat_file" 2>/dev/null || printf '0')"
  if [[ "$heartbeat_epoch" =~ ^[0-9]+$ ]] && (( heartbeat_epoch > 0 )); then
    heartbeat_age=$(( $(date +%s) - heartbeat_epoch ))
    printf 'Live heartbeat: %ss ago; elapsed=%ss; agent runs=%s\n' \
      "$heartbeat_age" \
      "$(jq -r '.elapsedSeconds // 0' "$heartbeat_file")" \
      "$(jq -r '.agentRuns // 0' "$heartbeat_file")"
    if (( heartbeat_age > 90 )); then printf 'Heartbeat warning: stale (>90s)\n'; fi
  fi
fi

workers_file="$RUNTIME_DIR/workers.pids"
active_roles=()
if [[ -s "$workers_file" ]]; then
  printf 'Workers:\n'
  while read -r worker_pid worker_fingerprint worker_role; do
    [[ "$worker_pid" =~ ^[0-9]+$ ]] || continue
    case "${worker_role:-}" in
      reference|practice|questions|review|mocks|qa|question_data|sidebar) ;;
      *) worker_role="unknown" ;;
    esac
    if status_process_matches "$worker_pid" "$worker_fingerprint"; then
      worker_state="running; identity verified"
      active_roles+=("$worker_role")
    elif kill -0 "$worker_pid" 2>/dev/null; then
      worker_state="identity mismatch; not active"
    else
      worker_state="stale"
    fi
    printf '  %s: PID %s (%s)\n' "${worker_role:-unknown}" "$worker_pid" "$worker_state"
  done < "$workers_file"
fi

integrator_pid_file="$RUNTIME_DIR/sessions/integrator.id.pid"
if [[ -f "$integrator_pid_file" ]]; then
  read -r integrator_pid integrator_fingerprint < "$integrator_pid_file" 2>/dev/null || true
  if [[ "${integrator_pid:-}" =~ ^[0-9]+$ ]] && status_process_matches "$integrator_pid" "${integrator_fingerprint:-}"; then
    printf '  integrator: PID %s (running; identity verified)\n' "$integrator_pid"
    active_roles+=("integrator")
  elif [[ "${integrator_pid:-}" =~ ^[0-9]+$ ]] && kill -0 "$integrator_pid" 2>/dev/null; then
    printf '  integrator: PID %s (identity mismatch; not active)\n' "$integrator_pid"
  else
    printf '  integrator: stale record\n'
  fi
fi
if (( ${#active_roles[@]} == 0 )); then
  printf 'Active roles: none\n'
else
  printf 'Active roles: %s\n' "${active_roles[*]}"
fi

session_dir="$RUNTIME_DIR/sessions"
if [[ -d "$session_dir" ]]; then
  session_count=0
  invalid_session_count=0
  while IFS= read -r session_file; do
    session_id="$(sed -n '1p' "$session_file" 2>/dev/null || true)"
    if [[ "$session_id" =~ ^[[:xdigit:]]{8}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{12}$ ]]; then
      session_count=$((session_count + 1))
    else
      invalid_session_count=$((invalid_session_count + 1))
    fi
  done < <(find "$session_dir" -maxdepth 1 -name '*.id' -type f 2>/dev/null | sort)
  printf 'Saved resumable sessions: %s\n' "$session_count"
  if (( invalid_session_count > 0 )); then
    printf 'Ignored invalid session records: %s (a new bounded session will replace each on its next turn)\n' "$invalid_session_count"
  fi
fi

section "Git"
if GIT_OPTIONAL_LOCKS=0 git -C "$REPO_ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch="$(GIT_OPTIONAL_LOCKS=0 git -C "$REPO_ROOT" branch --show-current 2>/dev/null || true)"
  commit="$(GIT_OPTIONAL_LOCKS=0 git -C "$REPO_ROOT" rev-parse --short HEAD 2>/dev/null || true)"
  printf 'Branch: %s\n' "${branch:-detached}"
  printf 'Commit: %s\n' "${commit:-unknown}"
  dirty="$(GIT_OPTIONAL_LOCKS=0 git -C "$REPO_ROOT" status --short --untracked-files=normal 2>/dev/null || true)"
  if [[ -z "$dirty" ]]; then
    printf 'Worktree: clean\n'
  else
    printf 'Worktree: dirty\n'
    printf '%s\n' "$dirty" | sed -n '1,20p' | sed 's/^/  /'
    dirty_count="$(printf '%s\n' "$dirty" | awk 'NF {count++} END {print count+0}')"
    if (( dirty_count > 20 )); then
      printf '  ... %s additional path(s)\n' "$((dirty_count - 20))"
    fi
  fi
else
  printf 'Git metadata unavailable\n'
fi

section "Progress checkpoint"
progress_file="$REPO_ROOT/PROGRESS.md"
if [[ -f "$progress_file" ]]; then
  sed -n '1,4p' "$progress_file"
  awk '
    /^## Current deployed checkpoint/ {printing=1}
    printing && /^## / && !/^## Current deployed checkpoint/ {exit}
    printing {print}
  ' "$progress_file"
  printf '\nImmediate next actions:\n'
  awk '
    /^## Immediate next actions/ {printing=1; next}
    printing && /^## / {exit}
    printing && NF {print}
  ' "$progress_file"
else
  printf 'PROGRESS.md is missing\n'
fi

section "Bug queue"
bug_file="$REPO_ROOT/BUG_QUEUE.json"
if [[ ! -f "$bug_file" ]]; then
  printf 'BUG_QUEUE.json is missing\n'
elif [[ "$json_backend" == "jq" ]]; then
  printf 'Counts: '
  jq -r '[.items[]?.status // "unknown"] | group_by(.) | map("\(.[0])=\(length)") | join(", ")' "$bug_file" 2>/dev/null || printf 'invalid JSON\n'
  printf 'Top unresolved:\n'
  jq -r '
    [.items[]? | select(.status != "verified")]
    | sort_by(({P0:0,P1:1,P2:2,P3:3}[.priority] // 9), .id)
    | .[:8][]
    | "  \(.priority // "?") \(.id): [\(.status // "unknown")] \(.title // "untitled")"
  ' "$bug_file" 2>/dev/null || printf '  unable to parse queue\n'
elif [[ "$json_backend" == "python3" ]]; then
  python3 - "$bug_file" <<'PY'
import json, sys
try:
    with open(sys.argv[1], encoding="utf-8") as handle:
        items = json.load(handle).get("items", [])
except Exception as exc:
    print(f"Unable to parse queue: {exc}")
    raise SystemExit(0)
counts = {}
for item in items:
    status = item.get("status", "unknown")
    counts[status] = counts.get(status, 0) + 1
print("Counts: " + ", ".join(f"{key}={counts[key]}" for key in sorted(counts)))
print("Top unresolved:")
rank = {"P0": 0, "P1": 1, "P2": 2, "P3": 3}
open_items = sorted((item for item in items if item.get("status") != "verified"), key=lambda item: (rank.get(item.get("priority"), 9), item.get("id", "")))
for item in open_items[:8]:
    print(f"  {item.get('priority', '?')} {item.get('id', '?')}: [{item.get('status', 'unknown')}] {item.get('title', 'untitled')}")
PY
else
  printf 'JSON parser unavailable (install jq or python3). Approximate status counts:\n'
  grep -Eo '"status"[[:space:]]*:[[:space:]]*"[^"]+"' "$bug_file" 2>/dev/null | sed -E 's/.*"([^"]+)"$/\1/' | sort | uniq -c | sed 's/^/  /' || true
fi

section "Parity matrix"
parity_file="$REPO_ROOT/PARITY_MATRIX.json"
if [[ ! -f "$parity_file" ]]; then
  printf 'PARITY_MATRIX.json is missing\n'
elif [[ "$json_backend" == "jq" ]]; then
  printf 'Visual: '
  jq -r '[.requirements[]?.visualStatus // "unknown"] | group_by(.) | map("\(.[0])=\(length)") | join(", ")' "$parity_file" 2>/dev/null || printf 'invalid JSON\n'
  printf 'Functional: '
  jq -r '[.requirements[]?.functionalStatus // "unknown"] | group_by(.) | map("\(.[0])=\(length)") | join(", ")' "$parity_file" 2>/dev/null || printf 'invalid JSON\n'
elif [[ "$json_backend" == "python3" ]]; then
  python3 - "$parity_file" <<'PY'
import json, sys
try:
    with open(sys.argv[1], encoding="utf-8") as handle:
        requirements = json.load(handle).get("requirements", [])
except Exception as exc:
    print(f"Unable to parse parity matrix: {exc}")
    raise SystemExit(0)
for label, field in (("Visual", "visualStatus"), ("Functional", "functionalStatus")):
    counts = {}
    for requirement in requirements:
        value = requirement.get(field, "unknown")
        counts[value] = counts.get(value, 0) + 1
    print(label + ": " + ", ".join(f"{key}={counts[key]}" for key in sorted(counts)))
PY
else
  printf 'JSON parser unavailable (install jq or python3).\n'
fi

section "Latest tests and deployment"
test_file="$REPO_ROOT/TEST_RESULTS.md"
if [[ -f "$test_file" ]]; then
  awk '
    /^Date:/ || /^Commit under test:/ {print}
    /^\| Gate \| Result \|/ {table=1}
    table {print}
    table && /^$/ {table=0}
  ' "$test_file"
  awk '
    /^## (CI and deployment|Deployment)/ {printing=1}
    printing && /^## / && !/^## (CI and deployment|Deployment)/ {exit}
    printing {print}
  ' "$test_file"
else
  printf 'TEST_RESULTS.md is missing\n'
fi
