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
_NODE_RUNTIME_SUPPORTED='22.13-22.x or 23.4+'
unset _node_runtime_dir

# Reads the major/minor version floor from .nvmrc using only builtins — `cat`, `head`
# and `sed` are each an EXEC (~0.25s under load; see
# tests/bash/run-sh-usage-exec-budget.bats), while `read` costs nothing.
_node_version_floor() {
  local nvmrc="$1" line='' major='' minor='' remainder=''
  if [[ -f "${nvmrc}" && -r "${nvmrc}" ]]; then
    read -r line < "${nvmrc}" || true # a 0-byte .nvmrc makes `read` false
  fi
  line="${line#v}"             # 'v22.13' -> '22.13'
  major="${line%%.*}"
  if [[ "${line}" == *.* ]]; then
    remainder="${line#*.}"
    minor="${remainder%%.*}"
  else
    minor=0
  fi
  # An unreadable or non-numeric .nvmrc falls back to the documented repo
  # minimum rather than accepting any node.
  if [[ -z "${major}" || "${major}" == *[!0-9]* || -z "${minor}" || "${minor}" == *[!0-9]* ]]; then
    major=22
    minor=13
  fi
  while [[ "${major}" == 0* && "${#major}" -gt 1 ]]; do major="${major#0}"; done
  while [[ "${minor}" == 0* && "${#minor}" -gt 1 ]]; do minor="${minor#0}"; done
  if ((major < 22 || (major == 22 && minor < 13))); then
    major=22
    minor=13
  elif ((major == 23 && minor < 4)); then
    minor=4
  fi
  if ((minor == 0)); then printf '%s' "${major}"; else printf '%s.%s' "${major}" "${minor}"; fi
}

_node_version_on_path() {
  local current='' major='' minor='' remainder=''
  command -v node >/dev/null 2>&1 || return 1
  current="$(node -v 2>/dev/null || true)"
  current="${current#v}"
  major="${current%%.*}"
  remainder="${current#*.}"
  minor="${remainder%%.*}"
  [[ -n "${major}" && "${major}" != *[!0-9]* && -n "${minor}" && "${minor}" != *[!0-9]* ]] || return 1
  printf '%s.%s' "${major}" "${minor}"
}

_node_version_satisfies() {
  local current_major current_minor required_major required_minor
  IFS=. read -r current_major current_minor <<< "$1"
  IFS=. read -r required_major required_minor <<< "$2"
  current_minor="${current_minor:-0}"
  required_minor="${required_minor:-0}"
  if ! ((
    (current_major == 22 && current_minor >= 13)
    || (current_major == 23 && current_minor >= 4)
    || current_major >= 24
  )); then
    return 1
  fi
  ((current_major > required_major || (current_major == required_major && current_minor >= required_minor)))
}

# nvm use rewrites an existing nvm PATH entry in place and does not prepend,
# so a stale earlier `node` (test stub, old system binary) would still win.
# Only an NVM_BIN belonging to the nvm just sourced is trusted — a leftover
# host NVM_BIN must not mask a dummy or missing nvm.sh.
_node_runtime_prefer_nvm_bin() {
  [[ -n "${NVM_BIN:-}" && -n "${NVM_DIR:-}" && -d "${NVM_BIN}" ]] || return 0
  [[ "${NVM_BIN}" == "${NVM_DIR}"/* ]] || return 0
  PATH="${NVM_BIN}:${PATH}"
  hash -r
}

# Ensures `node` is on PATH, preferring one that is already there.
#
# Safe to call more than once, and safe to call from a script running under
# `set -Eeuo pipefail` — see the explicit `return 0` below.
load_node_runtime() {
  local required current=''
  required="$(_node_version_floor "${NODE_RUNTIME_NVMRC}")"
  if current="$(_node_version_on_path)" && _node_version_satisfies "${current}" "${required}"; then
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
    _node_runtime_prefer_nvm_bin
  fi
  if current="$(_node_version_on_path)" && _node_version_satisfies "${current}" "${required}"; then
    return 0
  fi
  printf 'Node.js %s is required (.nvmrc floor: %s); install it with nvm or add it to PATH.\n' \
    "${_NODE_RUNTIME_SUPPORTED}" "${required}" >&2
  return 2
}
