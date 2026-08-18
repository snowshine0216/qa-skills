#!/usr/bin/env bash
# Resolve the MAIN worktree root — the bash twin of lib/run-trace/paths.mjs.
#
# WHY THIS IS SHARED. Deriving the output root from module location
# (`cd "${SKILL_ROOT}/../.."`) makes every linked worktree write its own output/
# tree, so deleting the worktree destroys the runs with no trace anywhere. Both
# qa-plan-orchestrator and qa-browser-test had that bug. Fixing the second one by
# copying the first one's function would leave two implementations of one rule in
# bash and a third in node — and paths.mjs's header already warns that two
# resolvers for one rule is precisely how the trees split apart.
#
# `--path-format=absolute` is REQUIRED. Plain `--git-common-dir` answers the
# relative string '.git' from the main checkout, whose dirname is '.', which
# resolves against cwd — right by accident in the main checkout and wrong
# everywhere else.
#
# `pwd -P` matches paths.mjs's realpath canonicalization. On macOS git answers
# /private/var/... while a filesystem walk from a /var/... cwd answers /var/...,
# and two spellings of one directory are two output trees — the very stranding
# this file exists to prevent.
#
# Usage:
#   source "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
#   REPO_ROOT="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${COMMON_DIR}" "${FALLBACK}")}"
#
#   $1  directory to resolve from (required)
#   $2  last-resort root if every strategy fails (optional; defaults to $1)

# Captured at source time so the function can find the node twin after being
# sourced into another script. A standalone clone under these prefixes has its
# own .git, so --git-common-dir's parent is the clone — delegate to node rather
# than returning that clone as the data root.
# `${var%/*}` rather than `dirname`: run.sh usage errors must not fork
# path-surgery binaries (tests/bash/run-sh-usage-exec-budget.bats).
_src="${BASH_SOURCE[0]}"
_dir="${_src%/*}"
if [[ "${_dir}" == "${_src}" ]]; then
  _dir='.'
elif [[ -z "${_dir}" ]]; then
  _dir='/'
fi
_QA_SKILLS_RUN_TRACE_DIR="$(CDPATH= cd "${_dir}" && pwd -P)"
_QA_SKILLS_RESOLVE_MAIN_ROOT_CLI="${_QA_SKILLS_RUN_TRACE_DIR}/cli/resolveMainRoot.mjs"
_QA_SKILLS_NODE_RUNTIME_SH="$(CDPATH= cd "${_QA_SKILLS_RUN_TRACE_DIR}/../bash" && pwd -P)/nodeRuntime.sh"
unset _src _dir
# shellcheck disable=SC1091
source "${_QA_SKILLS_NODE_RUNTIME_SH}"

qa_skills_is_managed_checkout() {
  case "$1" in
    */.grok/worktrees/*|*/.codex/worktrees/*|*/.claude/worktrees/*) return 0 ;;
    *) return 1 ;;
  esac
}

qa_skills_emit_repo_root() {
  local candidate="$1"
  local start="$2"
  if qa_skills_is_managed_checkout "${candidate}"; then
    load_node_runtime || return $?
    node "${_QA_SKILLS_RESOLVE_MAIN_ROOT_CLI}" "${start}"
    return
  fi
  printf '%s\n' "${candidate}"
}

qa_skills_main_repo_root() {
  local start="${1:-${PWD}}"
  local fallback="${2:-${start}}"
  local common_dir dir gitdir parent resolved next

  common_dir="$(git -C "${start}" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
  if [[ -n "${common_dir}" && "${common_dir}" == /* ]]; then
    # `${x%/*}` rather than `dirname`: this runs on EVERY invocation of every
    # skill entrypoint that sources a common.sh, and on a loaded host an
    # external exec costs ~0.25s (see run.sh's prologue for the measurement).
    # `common_dir` is guaranteed absolute by the guard above, so the only shape
    # needing care is a root child ('/.git'), where stripping leaves ''.
    parent="${common_dir%/*}"
    resolved="$(cd "${parent:-/}" && pwd -P)"
    qa_skills_emit_repo_root "${resolved}" "${start}"
    return
  fi

  # Filesystem fallback: walk up to the nearest .git — a DIRECTORY in the main
  # worktree, a FILE (containing `gitdir: <main>/.git/worktrees/<name>`) in a
  # linked one. Used when git is absent from PATH or predates --path-format.
  dir="$(cd "${start}" && pwd -P)"
  while [[ "${dir}" != "/" ]]; do
    if [[ -d "${dir}/.git" ]]; then
      qa_skills_emit_repo_root "${dir}" "${start}"
      return
    fi
    if [[ -f "${dir}/.git" ]]; then
      gitdir="$(sed -n 's/^gitdir: *//p' "${dir}/.git")"
      [[ "${gitdir}" == /* ]] || gitdir="${dir}/${gitdir}"
      if [[ -d "${gitdir}" ]]; then
        resolved="$(cd "${gitdir}/../../.." && pwd -P)"
        qa_skills_emit_repo_root "${resolved}" "${start}"
        return
      fi
    fi
    next="${dir%/*}"
    [[ -n "${next}" ]] || next="/"
    if [[ "${next}" == "${dir}" ]]; then
      break
    fi
    dir="${next}"
  done

  (cd "${fallback}" && pwd -P)
}
