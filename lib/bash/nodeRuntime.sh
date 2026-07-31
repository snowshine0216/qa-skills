#!/usr/bin/env bash
# Shared `load_node_runtime` for every skills/*/scripts/run.sh.
#
# WHY THIS FILE EXISTS. Sourcing nvm.sh is the most expensive thing a run.sh
# does, and it is almost never necessary. Measured on this 14-core host while
# other worktrees ran vitest (load average ~9):
#
#     source nvm.sh          8.93s wall / 0.24s CPU
#     `node -v` probe        ~0.25s
#
# 0.24s of CPU inside 8.93s of wall clock is the whole story: the cost is
# fork-bound, so it scales with the load of OTHER processes rather than with
# anything the script does. Under `spawnSync(..., { timeout })` in the vitest
# suites that tax is what gets children signal-killed — the child returns
# `status: null` with EMPTY stdout/stderr, which reads as "the error message
# vanished" and appears to move at random. It has now been diagnosed three
# separate times (#374 `--help`, #480 the qa-browser-test verbs, and the
# qa-plan-gap-miner suites), so the rule lives in ONE place with ONE guard:
# tests/bash/run-sh-node-runtime.bats, covering every skill's run.sh.
#
# TWO RULES, AND THEY ARE NOT THE SAME:
#
#   1. A path that never starts node must never load a node runtime. That is
#      call-site ORDERING: usage/validation errors stay ABOVE the call.
#
#   2. Even a path that DOES start node must not source nvm when PATH already
#      carries a node satisfying .nvmrc. nvm is a WAY TO OBTAIN node, never a
#      requirement of its own, so the source is the fallback it always was
#      semantically.
#
# Rule 2 is why this file exists rather than a lazy call alone. qa-plan-gap-miner
# delegates all argv parsing to node for testability, so EVERY path except the
# `--help` heredoc invokes node: deferring the source would have saved nothing,
# and its no-args usage error still cost ~12s against a 10s test timeout.
#
# shellcheck shell=bash

# .nvmrc lives at the repo root, two levels above this file (lib/bash/). Derived
# from this file's own location so callers pass nothing and cannot get it wrong.
# Overridable for tests.
_node_runtime_dir="${BASH_SOURCE[0]%/*}"
if [[ "${_node_runtime_dir}" == "${BASH_SOURCE[0]}" ]]; then
  _node_runtime_dir='.' # no '/' at all ('nodeRuntime.sh')
elif [[ -z "${_node_runtime_dir}" ]]; then
  _node_runtime_dir='/' # a root child ('/nodeRuntime.sh')
fi
: "${NODE_RUNTIME_NVMRC:="${_node_runtime_dir}/../../.nvmrc"}"
unset _node_runtime_dir

# Reads the major-version floor from .nvmrc using only builtins — `cat`, `head`
# and `sed` are each an EXEC (~0.25s under load; see
# tests/bash/run-sh-usage-exec-budget.bats), while `read` costs nothing.
_node_major_floor() {
  local nvmrc="$1" line='' digits=''
  if [[ -f "${nvmrc}" && -r "${nvmrc}" ]]; then
    read -r line < "${nvmrc}" || true # a 0-byte .nvmrc makes `read` false
  fi
  line="${line#v}"             # 'v22' -> '22'
  digits="${line%%[!0-9]*}"    # '22.1' / '22\r' -> '22'
  # An unreadable or non-numeric .nvmrc falls back to the documented repo
  # minimum (CLAUDE.md "Node.js Environment") rather than accepting any node.
  [[ -n "${digits}" ]] || digits=22
  while [[ "${digits}" == 0* && "${#digits}" -gt 1 ]]; do digits="${digits#0}"; done
  printf '%s' "${digits}"
}

_node_major_on_path() {
  local current=''
  command -v node >/dev/null 2>&1 || return 1
  current="$(node -v 2>/dev/null || true)"
  current="${current#v}"
  current="${current%%.*}"
  case "${current}" in
    '' | *[!0-9]*) return 1 ;;
  esac
  printf '%s' "${current}"
}

# Ensures `node` is on PATH, preferring one that is already there.
#
# Safe to call more than once, and safe to call from a script running under
# `set -Eeuo pipefail` — see the explicit `return 0` below.
load_node_runtime() {
  local required current=''
  required="$(_node_major_floor "${NODE_RUNTIME_NVMRC}")"
  # Major only: .nvmrc pins '22' as a FLOOR, so a newer major satisfies it.
  if current="$(_node_major_on_path)" && ((current >= required)); then
    return 0
  fi
  # Fallback: no node, or one too old for .nvmrc. Respect a caller-set NVM_DIR.
  if [[ -z "${NVM_DIR:-}" && -n "${HOME:-}" ]]; then
    NVM_DIR="${HOME}/.nvm"
  fi
  export NVM_DIR="${NVM_DIR:-}"
  # A refusal to load (for example nvm's npm_config_prefix exit 11) propagates.
  # An absent nvm falls through to the explicit dependency error below.
  if [[ -n "${NVM_DIR}" && -f "$NVM_DIR/nvm.sh" && -s "$NVM_DIR/nvm.sh" ]]; then
    # shellcheck disable=SC1091
    \. "$NVM_DIR/nvm.sh" || return $?
  fi
  if current="$(_node_major_on_path)" && ((current >= required)); then
    return 0
  fi
  printf 'Node.js %s or newer is required; install it with nvm or add it to PATH.\n' \
    "${required}" >&2
  return 2
}
