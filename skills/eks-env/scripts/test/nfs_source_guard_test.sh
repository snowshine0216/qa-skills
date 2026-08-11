#!/usr/bin/env bash
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GUARD="$HERE/../lib/nfs-source-guard.sh"
ROOT=$(mktemp -d)
trap 'rm -rf "$ROOT"' EXIT
pass=0; fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass + 1)); else fail=$((fail + 1)); fi; }

run_odbc_case() { # $1=mode $2=expected rc
  local mode="$1" expected="$2" out="$ROOT/odbc-$1"
  mkdir -p "$out"
  if [[ "$mode" == captured-* ]]; then
    printf 'source-dsn\n' > "$out/odbc.ini.current"
    printf '/source/odbc.ini\n' > "$out/odbc.ini.current.path"
  elif [[ "$mode" == corrupt-pair ]]; then
    printf 'source-dsn\n' > "$out/odbc.ini.current"
  fi
  set +e
  (
    source "$GUARD"
    NS=test-ns; RELEASE=test-release; ODBC_MODE="$mode"
    die() { exit 90; }
    log() { :; }
    kc() {
      case "$*" in
        *"get pods -o name"*) [[ "$ODBC_MODE" == absent-still-absent ]] || echo pod/test-release-iserver-0 ;;
        *"containers[0].name"*) echo iserver ;;
      esac
    }
    container_for_pod() { echo iserver; }
    capture_exec() {
      if [[ "$*" == *"pgrep -x MSTRSvr"* ]]; then
        [[ "$ODBC_MODE" == probe-error ]] && return 1
        [[ "$ODBC_MODE" == absent-still-absent ]] || {
          [[ "$ODBC_MODE" == captured-path-changed ]] && echo /changed/odbc.ini || echo /source/odbc.ini
        }
        return 0
      fi
      [[ "$ODBC_MODE" == captured-content-changed ]] && printf 'changed-dsn\n' || printf 'source-dsn\n'
    }
    verify_source_odbc "$out"
  )
  local rc=$?
  set -e 2>/dev/null || true
  if { [[ "$expected" == success && "$rc" -eq 0 ]] || [[ "$expected" == failure && "$rc" -ne 0 ]]; }; then
    note "PASS ODBC guard $mode -> $expected"
  else
    note "FAIL ODBC guard $mode expected $expected, rc=$rc"
  fi
}

run_lock_test() {
  local state="$ROOT/cluster-lock" out="$ROOT/lock-out"
  mkdir -p "$state" "$out"
  set +e
  (
    source "$GUARD"
    OUT_DIR="$out"; NS=test-ns; LOCK_STATE="$state"
    die() { exit 90; }
    log() { :; }
    kc() {
      case "$*" in
        *"create -f -"*)
          [[ ! -e "$LOCK_STATE/owner" ]] || return 1
          sed -n 's/^  holderIdentity: "\(.*\)"/\1/p' > "$LOCK_STATE/owner" ;;
        *"get lease"*"holderIdentity"*) [[ -e "$LOCK_STATE/owner" ]] && cat "$LOCK_STATE/owner" ;;
        *"delete lease"*) rm -f "$LOCK_STATE/owner" ;;
      esac
    }
    acquire_migration_lock
    [[ -s "$LOCK_STATE/owner" ]] || exit 91
    release_migration_lock
    [[ ! -e "$LOCK_STATE/owner" ]] || exit 92
  )
  local rc=$?
  set -e 2>/dev/null || true
  [[ "$rc" -eq 0 ]] && note "PASS cluster lock is created and ownership-cleaned" || note "FAIL cluster lock lifecycle rc=$rc"
}

run_lock_contention_test() {
  local state="$ROOT/cluster-lock-contended" out="$ROOT/lock-out-contended"
  mkdir -p "$state" "$out"; printf 'other-host-owner\n' > "$state/owner"
  set +e
  (
    source "$GUARD"
    OUT_DIR="$out"; NS=test-ns; LOCK_STATE="$state"
    die() { exit 90; }; log() { :; }
    kc() {
      case "$*" in
        *"create -f -"*) return 1 ;;
        *"get lease"*"holderIdentity"*) cat "$LOCK_STATE/owner" ;;
        *"delete lease"*) rm -f "$LOCK_STATE/owner" ;;
      esac
    }
    acquire_migration_lock
  )
  local rc=$?
  set -e 2>/dev/null || true
  if [[ "$rc" -ne 0 ]] && grep -qx other-host-owner "$state/owner"; then
    note "PASS contended cluster lock fails closed without deleting its owner"
  else
    note "FAIL contended cluster lock was acquired or foreign ownership was removed"
  fi
}

run_pid_write_failure_cleanup_test() {
  local out="$ROOT/lock-out-pid-write-failure"
  mkdir -p "$out"
  set +e
  (
    source "$GUARD"
    OUT_DIR="$out"; NS=test-ns
    die() { exit 90; }; log() { :; }
    printf() { return 1; }
    kc() { exit 93; }
    acquire_migration_lock
  )
  local rc=$?
  set -e 2>/dev/null || true
  if [[ "$rc" -ne 0 && ! -d "$out/.migration.lock" ]]; then
    note "PASS pid-write failure releases the local lock"
  else
    note "FAIL pid-write failure left a stale local lock"
  fi
}

run_odbc_case captured-unchanged success
run_odbc_case captured-content-changed failure
run_odbc_case captured-path-changed failure
run_odbc_case absent-still-absent success
run_odbc_case absent-now-present failure
run_odbc_case corrupt-pair failure
run_odbc_case probe-error failure
run_lock_test
run_lock_contention_test
run_pid_write_failure_cleanup_test

echo "summary: $pass passed, $fail failed"
exit "$fail"
