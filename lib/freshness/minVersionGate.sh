#!/usr/bin/env bash
# lib/freshness/minVersionGate.sh — refuse to run a skill from an install older
# than origin/main's MIN_VERSION (the owner raises MIN_VERSION by hand, only for
# changes that break older installs).
#
# The minimum comes from $QA_SKILLS_HOME/remote-min-version, which
# bin/qa-skills-update-check records after each fetch of origin/main. The local
# MIN_VERSION file is NOT the source: a stale checkout's copy is just as stale as
# its VERSION, so comparing the two could never block anything.
#
# Usage (first lines of every skills/*/scripts/run.sh, after SCRIPT_DIR):
#   source "${SCRIPT_DIR}/../../../lib/freshness/minVersionGate.sh"
#   qa_skills_min_version_gate || exit 3
#
# Pure bash, no forks: run.sh usage paths have exec budgets.
#   $1  install root holding VERSION (default: this repo)
# Env:
#   QA_SKILLS_MIN_VERSION       overrides the recorded upstream minimum (tests, emergencies)
#   QA_SKILLS_HOME              where the recorded minimum lives (default ~/.qa-skills)
#   QA_SKILLS_SKIP_MIN_VERSION=1  bypass (CI bootstrapping only)
# Returns 3 (message on stderr) when blocked, else 0. Unparseable versions never block.

_qa_skills_gate_src="${BASH_SOURCE[0]}"
_QA_SKILLS_GATE_ROOT="${_qa_skills_gate_src%/lib/freshness/*}"
unset _qa_skills_gate_src

_qa_skills_read_first_line() {
  local line=""
  [ -r "$1" ] && IFS= read -r line < "$1"
  line="${line//[[:space:]]/}"
  printf '%s' "${line#v}"
}

# _qa_skills_version_lt A B → 0 when A < B (dotted numeric, missing parts = 0)
_qa_skills_version_lt() {
  local IFS=.
  local -a a=($1) b=($2)
  local i x y
  for (( i = 0; i < 4; i++ )); do
    x="${a[i]:-0}"; y="${b[i]:-0}"
    [[ "$x" =~ ^[0-9]+$ && "$y" =~ ^[0-9]+$ ]] || return 1
    (( 10#$x < 10#$y )) && return 0
    (( 10#$x > 10#$y )) && return 1
  done
  return 1
}

qa_skills_min_version_gate() {
  local root="${1:-$_QA_SKILLS_GATE_ROOT}" have need
  [ "${QA_SKILLS_SKIP_MIN_VERSION:-}" = "1" ] && return 0
  need="${QA_SKILLS_MIN_VERSION:-$(_qa_skills_read_first_line "${QA_SKILLS_HOME:-$HOME/.qa-skills}/remote-min-version")}"
  [ -n "$need" ] || return 0
  have="$(_qa_skills_read_first_line "$root/VERSION")"
  _qa_skills_version_lt "$have" "$need" || return 0
  printf '%s\n' \
    "qa-skills $have is older than MIN_VERSION $need on origin/main, the oldest release skills support." \
    "Run: qa-skills update" >&2
  return 3
}
