#!/usr/bin/env bash
# Bounded cluster exec used exclusively while capturing migration state.

capture_watchdog() {
  local target="$1" napper=""
  trap 'kill "$napper" 2>/dev/null; exit 0' TERM
  sleep "$MIGRATE_CAPTURE_TIMEOUT_SECONDS" & napper=$!
  wait "$napper" 2>/dev/null || exit 0
  kill -TERM "$target" 2>/dev/null || exit 0
  sleep 1 & napper=$!
  wait "$napper" 2>/dev/null || exit 0
  kill -KILL "$target" 2>/dev/null || true
  exit 124
}

capture_exec() {
  kubectl --kubeconfig "$KUBECONFIG_PATH" -n "$NS" exec "$@" &
  local command_pid=$! watchdog_pid command_status watchdog_status
  capture_watchdog "$command_pid" >/dev/null 2>&1 & watchdog_pid=$!
  wait "$command_pid"; command_status=$?
  if kill -TERM "$watchdog_pid" 2>/dev/null; then
    wait "$watchdog_pid" 2>/dev/null || true
    return "$command_status"
  fi
  wait "$watchdog_pid"; watchdog_status=$?
  [[ "$watchdog_status" -eq 124 ]] && return 124
  return "$command_status"
}
