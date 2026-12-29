#!/usr/bin/env bash

# Trusted runtime helpers for run.sh, status.sh and stop.sh. This file is
# committed code; the user-authored config is parsed strictly as data below.

medentry_runtime_dir() {
  local project_root="$1" project_key runtime_base
  : "${HOME:?HOME is required to locate the private orchestrator runtime}"
  command -v shasum >/dev/null 2>&1 || { printf 'shasum is required for private runtime identity\n' >&2; return 1; }
  runtime_base="${ME_ORCHESTRATOR_RUNTIME_ROOT:-$HOME/.medentry-qbank-orchestrator}"
  case "$runtime_base" in
    /*) ;;
    *) printf 'Private runtime root must be an absolute path\n' >&2; return 1 ;;
  esac
  case "/$runtime_base/" in
    *'/../'*|*'/./'*) printf 'Private runtime root must not contain dot path components\n' >&2; return 1 ;;
  esac
  runtime_base="${runtime_base%/}"
  case "$runtime_base" in
    "$project_root"|"$project_root"/*) printf 'Private runtime root must stay outside the worker project\n' >&2; return 1 ;;
  esac
  project_key="$(printf '%s' "$project_root" | shasum -a 256 | awk '{print $1}')"
  [[ "$project_key" =~ ^[a-f0-9]{64}$ ]] || return 1
  printf '%s/%s\n' "$runtime_base" "$project_key"
}

medentry_prepare_runtime_tree() {
  local runtime_dir="$1" runtime_base existing_link directory
  runtime_base="$(dirname "$runtime_dir")"
  for directory in "$runtime_base" "$runtime_dir"; do
    if [[ -L "$directory" ]]; then
      printf 'Unsafe orchestrator runtime symlink: %s\n' "$directory" >&2
      return 1
    fi
    if [[ -e "$directory" && ! -d "$directory" ]]; then
      printf 'Orchestrator runtime path is not a directory: %s\n' "$directory" >&2
      return 1
    fi
    mkdir -p "$directory" || return 1
    [[ -d "$directory" && ! -L "$directory" ]] || return 1
    chmod 700 "$directory" 2>/dev/null || true
  done

  existing_link="$(find "$runtime_dir" -type l -print -quit 2>/dev/null || true)"
  if [[ -n "$existing_link" ]]; then
    printf 'Unsafe symlink found in orchestrator runtime: %s\n' "$existing_link" >&2
    return 1
  fi

  for directory in logs reports sessions prompts sandbox; do
    medentry_assert_safe_runtime_directory "$runtime_dir" "$runtime_dir/$directory" || return 1
  done
}

medentry_assert_runtime_tree_read_only() {
  local runtime_dir="$1" runtime_base existing_link
  runtime_base="$(dirname "$runtime_dir")"
  if [[ -L "$runtime_base" || ( -e "$runtime_base" && ! -d "$runtime_base" ) ]]; then
    printf 'Unsafe orchestrator runtime base: %s\n' "$runtime_base" >&2
    return 1
  fi
  [[ -e "$runtime_dir" ]] || return 0
  if [[ -L "$runtime_dir" || ! -d "$runtime_dir" ]]; then
    printf 'Unsafe orchestrator runtime path: %s\n' "$runtime_dir" >&2
    return 1
  fi
  existing_link="$(find "$runtime_dir" -type l -print -quit 2>/dev/null || true)"
  if [[ -n "$existing_link" ]]; then
    printf 'Unsafe symlink found in orchestrator runtime: %s\n' "$existing_link" >&2
    return 1
  fi
}

medentry_assert_safe_runtime_directory() {
  local runtime_dir="$1" directory="$2" parent relative component current next old_ifs
  case "$directory" in
    "$runtime_dir"|"$runtime_dir"/*) ;;
    *) printf 'Runtime directory escapes trusted root: %s\n' "$directory" >&2; return 1 ;;
  esac
  [[ -d "$runtime_dir" && ! -L "$runtime_dir" ]] || return 1
  if [[ "$directory" == "$runtime_dir" ]]; then return 0; fi
  parent="$(dirname "$directory")"
  relative="${parent#"$runtime_dir"}"
  relative="${relative#/}"
  current="$runtime_dir"
  old_ifs="$IFS"
  IFS='/'
  for component in $relative; do
    [[ -n "$component" && "$component" != '.' && "$component" != '..' ]] || { IFS="$old_ifs"; return 1; }
    next="$current/$component"
    if [[ -L "$next" || ( -e "$next" && ! -d "$next" ) ]]; then
      IFS="$old_ifs"
      printf 'Unsafe orchestrator runtime directory: %s\n' "$next" >&2
      return 1
    fi
    if [[ ! -d "$next" ]]; then mkdir "$next" || { IFS="$old_ifs"; return 1; }; fi
    current="$next"
  done
  IFS="$old_ifs"
  if [[ -L "$directory" || ( -e "$directory" && ! -d "$directory" ) ]]; then
    printf 'Unsafe orchestrator runtime directory: %s\n' "$directory" >&2
    return 1
  fi
  if [[ ! -d "$directory" ]]; then mkdir "$directory" || return 1; fi
  [[ -d "$directory" && ! -L "$directory" ]] || return 1
}

medentry_assert_safe_runtime_target() {
  local runtime_dir="$1" target="$2" parent
  case "$target" in
    "$runtime_dir"/*) ;;
    *) printf 'Runtime file escapes trusted root: %s\n' "$target" >&2; return 1 ;;
  esac
  parent="$(dirname "$target")"
  medentry_assert_safe_runtime_directory "$runtime_dir" "$parent" || return 1
  if [[ -L "$target" || ( -e "$target" && ! -f "$target" ) ]]; then
    printf 'Unsafe orchestrator runtime file: %s\n' "$target" >&2
    return 1
  fi
}

medentry_load_config() {
  local config_file="$1" line key value
  [[ -e "$config_file" ]] || return 0
  if [[ -L "$config_file" || ! -f "$config_file" ]]; then
    printf 'Unsafe orchestrator config path: %s\n' "$config_file" >&2
    return 1
  fi
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    case "$line" in ''|'#'*) continue ;; esac
    if [[ ! "$line" =~ ^(ME_[A-Z0-9_]+)=([^[:space:]#]*)$ ]]; then
      printf 'Invalid orchestrator config line (expected KEY=value data only): %s\n' "$line" >&2
      return 1
    fi
    key="${BASH_REMATCH[1]}"
    value="${BASH_REMATCH[2]}"
    case "$key" in
      ME_MAX_WORKERS|ME_MAX_CYCLES|ME_MAX_RUNTIME_SECONDS|ME_AGENT_TIMEOUT_SECONDS|ME_REGRESSION_TIMEOUT_SECONDS|ME_MAX_RETRIES|ME_RETRY_BASE_SECONDS|ME_RATE_LIMIT_COOLDOWN_SECONDS|ME_MAX_AGENT_RUNS|ME_ROLE_OFFSET|ME_RUN_REGRESSION|ME_START_PREVIEW|ME_CODEX_MODEL|ME_DRY_RUN) ;;
      *) printf 'Unknown orchestrator config key: %s\n' "$key" >&2; return 1 ;;
    esac
    case "$key" in
      ME_CODEX_MODEL)
        [[ "$value" =~ ^[A-Za-z0-9._:-]*$ ]] || { printf 'Invalid model value in orchestrator config\n' >&2; return 1; }
        ;;
      ME_RUN_REGRESSION|ME_START_PREVIEW|ME_DRY_RUN)
        [[ "$value" == '0' || "$value" == '1' ]] || { printf 'Invalid boolean value for %s\n' "$key" >&2; return 1; }
        ;;
      *)
        [[ "$value" =~ ^[0-9]+$ ]] || { printf 'Invalid integer value for %s\n' "$key" >&2; return 1; }
        ;;
    esac
    printf -v "$key" '%s' "$value"
  done < "$config_file"
}

medentry_report_status_is_success() {
  case "${1:-}" in
    completed|partial) return 0 ;;
    blocked|failed|*) return 1 ;;
  esac
}

medentry_private_import_root() {
  local project_root="$1" data_root imported_root canonical_data canonical_imported
  data_root="$project_root/data"
  imported_root="$data_root/imported"
  if [[ -L "$data_root" || ( -e "$data_root" && ! -d "$data_root" ) ]]; then
    printf 'Private import parent is not a safe directory: %s\n' "$data_root" >&2
    return 1
  fi
  [[ -d "$data_root" ]] || mkdir "$data_root" || return 1
  if [[ -L "$imported_root" || ( -e "$imported_root" && ! -d "$imported_root" ) ]]; then
    printf 'Private import root is not a safe directory: %s\n' "$imported_root" >&2
    return 1
  fi
  [[ -d "$imported_root" ]] || mkdir "$imported_root" || return 1
  canonical_data="$(CDPATH= cd -- "$data_root" && pwd -P)" || return 1
  canonical_imported="$(CDPATH= cd -- "$imported_root" && pwd -P)" || return 1
  if [[ "$canonical_imported" != "$canonical_data/imported" ]]; then
    printf 'Private import root escapes its expected parent: %s\n' "$canonical_imported" >&2
    return 1
  fi
  printf '%s\n' "$canonical_imported"
}

medentry_write_role_sandbox_profile() {
  local runtime_dir="$1" target="$2" private_root="$3" role="$4" project_root="$5" codex_root="$6" temp_root="$7"
  local probe_root probe_parameter_root probe_file
  if [[ "$(uname -s)" != 'Darwin' || ! -x /usr/bin/sandbox-exec ]]; then
    printf 'Per-role private-data isolation requires macOS sandbox-exec; refusing an unisolated shared run\n' >&2
    return 1
  fi
  [[ -d "$private_root" && ! -L "$private_root" ]] || {
    printf 'Private import root is unavailable or unsafe: %s\n' "$private_root" >&2
    return 1
  }
  for writable_root in "$project_root" "$runtime_dir" "$codex_root" "$temp_root"; do
    [[ -d "$writable_root" && ! -L "$writable_root" ]] || {
      printf 'Native sandbox writable root is unavailable or unsafe: %s\n' "$writable_root" >&2
      return 1
    }
  done
  medentry_assert_safe_runtime_target "$runtime_dir" "$target" || return 1
  case "$role" in
    question_data)
      printf '%s\n' \
        '(version 1)' \
        '(allow default)' \
        '(deny appleevent-send)' \
        '(deny file-write*)' \
        '(allow file-write* (literal (param "PROJECT_ROOT")) (subpath (param "PROJECT_ROOT")))' \
        '(allow file-write* (literal (param "RUNTIME_ROOT")) (subpath (param "RUNTIME_ROOT")))' \
        '(allow file-write* (literal (param "CODEX_ROOT")) (subpath (param "CODEX_ROOT")))' \
        '(allow file-write* (literal (param "TEMP_ROOT")) (subpath (param "TEMP_ROOT")))' \
        '(allow file-write-data (literal "/dev/null"))' \
        '(deny file-write* (literal (param "PRIVATE_ROOT")) (subpath (param "PRIVATE_ROOT")))' > "$target" || return 1
      ;;
    *)
      printf '%s\n' \
        '(version 1)' \
        '(allow default)' \
        '(deny appleevent-send)' \
        '(deny file-write*)' \
        '(allow file-write* (literal (param "PROJECT_ROOT")) (subpath (param "PROJECT_ROOT")))' \
        '(allow file-write* (literal (param "RUNTIME_ROOT")) (subpath (param "RUNTIME_ROOT")))' \
        '(allow file-write* (literal (param "CODEX_ROOT")) (subpath (param "CODEX_ROOT")))' \
        '(allow file-write* (literal (param "TEMP_ROOT")) (subpath (param "TEMP_ROOT")))' \
        '(allow file-write-data (literal "/dev/null"))' \
        '(deny file-read* file-write* (literal (param "PRIVATE_ROOT")) (subpath (param "PRIVATE_ROOT")))' > "$target" || return 1
      ;;
  esac
  chmod 600 "$target" 2>/dev/null || true

  # Validate the generated policy against a synthetic canary in the trusted
  # runtime. This proves the host supports the required read/write denials
  # without opening or enumerating any private candidate file.
  probe_root="$runtime_dir/sandbox/probe"
  medentry_assert_safe_runtime_directory "$runtime_dir" "$probe_root" || return 1
  probe_parameter_root="$(CDPATH= cd -- "$probe_root" && pwd -P)" || return 1
  probe_file="$probe_root/canary"
  medentry_assert_safe_runtime_target "$runtime_dir" "$probe_file" || return 1
  printf 'sandbox-canary\n' > "$probe_file" || return 1
  if [[ "$role" == 'question_data' ]]; then
    /usr/bin/sandbox-exec -f "$target" \
      -D "PRIVATE_ROOT=$probe_parameter_root" -D "PROJECT_ROOT=$project_root" -D "RUNTIME_ROOT=$runtime_dir" \
      -D "CODEX_ROOT=$codex_root" -D "TEMP_ROOT=$temp_root" /bin/cat "$probe_file" >/dev/null 2>&1 || {
      printf 'Question-data sandbox unexpectedly denied read-only private access\n' >&2
      return 1
    }
  elif /usr/bin/sandbox-exec -f "$target" \
    -D "PRIVATE_ROOT=$probe_parameter_root" -D "PROJECT_ROOT=$project_root" -D "RUNTIME_ROOT=$runtime_dir" \
    -D "CODEX_ROOT=$codex_root" -D "TEMP_ROOT=$temp_root" /bin/cat "$probe_file" >/dev/null 2>&1; then
    printf 'Non-question sandbox failed to deny private reads\n' >&2
    return 1
  fi
  if /usr/bin/sandbox-exec -f "$target" \
    -D "PRIVATE_ROOT=$probe_parameter_root" -D "PROJECT_ROOT=$project_root" -D "RUNTIME_ROOT=$runtime_dir" \
    -D "CODEX_ROOT=$codex_root" -D "TEMP_ROOT=$temp_root" /usr/bin/touch "$probe_root/forbidden-write" >/dev/null 2>&1; then
    printf 'Role sandbox failed to deny private writes\n' >&2
    return 1
  fi
}

medentry_process_fingerprint() {
  local pid="$1" started process_cwd
  [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null || return 1
  command -v shasum >/dev/null 2>&1 || return 1
  started="$(ps -p "$pid" -o lstart= 2>/dev/null)"
  [[ -n "$started" ]] || return 1
  process_cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n 1)"
  [[ -n "$process_cwd" ]] || return 1
  printf '%s\n%s' "$started" "$process_cwd" | shasum -a 256 | awk '{print $1}'
}

medentry_process_matches() {
  local pid="$1" expected="$2" current
  current="$(medentry_process_fingerprint "$pid" 2>/dev/null)" || return 1
  [[ -n "$expected" && "$current" == "$expected" ]]
}
