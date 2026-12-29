#!/usr/bin/env bash

set -u

PROJECT_ROOT="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=scripts/orchestrator-runtime.sh
source "$PROJECT_ROOT/scripts/orchestrator-runtime.sh"
RUNTIME_DIR="$(medentry_runtime_dir "$PROJECT_ROOT")" || exit 1
PID_FILE="$RUNTIME_DIR/run.pid"
STOP_FILE="$RUNTIME_DIR/stop.request"

medentry_assert_runtime_tree_read_only "$RUNTIME_DIR" || exit 1
if [[ ! -d "$RUNTIME_DIR" || ! -f "$PID_FILE" ]]; then
  printf 'No running MedEntry orchestrator is recorded. No stop request was created.\n'
  exit 0
fi

read -r pid fingerprint < "$PID_FILE" 2>/dev/null || true
if [[ ! "$pid" =~ ^[0-9]+$ ]]; then
  printf 'The recorded orchestrator PID is invalid; no signal was sent.\n' >&2
  exit 1
fi

if ! kill -0 "$pid" 2>/dev/null; then
  printf 'Recorded PID %s is stale. No stop request was created.\n' "$pid"
  exit 0
fi

if ! medentry_process_matches "$pid" "${fingerprint:-}"; then
  printf 'Recorded PID %s no longer matches its supervisor start identity; no signal was sent.\n' "$pid" >&2
  exit 1
fi

command_line="$(ps -p "$pid" -o command= 2>/dev/null || true)"
if [[ "$command_line" != *"run.sh"* ]]; then
  printf 'PID %s does not look like this repository orchestrator; no signal was sent.\n' "$pid" >&2
  exit 1
fi

if ! command -v lsof >/dev/null 2>&1; then
  printf 'Cannot verify the recorded process working directory because lsof is unavailable; no signal was sent.\n' >&2
  exit 1
fi

process_cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n 1)"
if [[ -z "$process_cwd" || "$process_cwd" != "$PROJECT_ROOT" ]]; then
  printf 'PID %s could not be verified as this repository orchestrator; no signal was sent.\n' "$pid" >&2
  exit 1
fi

medentry_assert_safe_runtime_target "$RUNTIME_DIR" "$STOP_FILE" || exit 1
stop_tmp="$STOP_FILE.tmp.$$"
medentry_assert_safe_runtime_target "$RUNTIME_DIR" "$stop_tmp" || exit 1
printf 'requestedAt=%s\nrequestedByPid=%s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$$" > "$stop_tmp"
mv "$stop_tmp" "$STOP_FILE"

# Close the verification-to-signal window. If the recorded process ended or
# the PID was reused after the request was written, remove the request and do
# not signal the new process.
if ! medentry_process_matches "$pid" "$fingerprint"; then
  rm -f "$STOP_FILE"
  printf 'Recorded orchestrator identity ended before signalling; no signal was sent.\n'
  exit 0
fi
if ! kill -TERM "$pid" 2>/dev/null; then
  if medentry_process_matches "$pid" "$fingerprint"; then
    printf 'Could not signal verified orchestrator %s; the stop request remains active.\n' "$pid" >&2
    exit 2
  fi
  printf 'Orchestrator %s ended before the signal was delivered.\n' "$pid"
  exit 0
fi
remaining=20
while (( remaining > 0 )); do
  if ! medentry_process_matches "$pid" "$fingerprint"; then
    printf 'Orchestrator %s stopped gracefully.\n' "$pid"
    exit 0
  fi
  sleep 1
  remaining=$((remaining - 1))
done

printf 'Orchestrator %s is still checkpointing after 20 seconds. The stop request remains active; no force kill was used.\n' "$pid" >&2
exit 2
