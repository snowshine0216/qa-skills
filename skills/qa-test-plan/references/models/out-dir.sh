#!/usr/bin/env bash
# Default output folder for run-feature.sh and dump-graph.sh: the primary checkout's
# output/qa-test-plan/models/<module>/<UTC stamp>-<cfg><suffix>/, never a linked or managed worktree's own output/
# (gitignored, deleted with the worktree). A standalone clone, such as the installed copy, is its own root, as for
# every skill. QA_SKILLS_MAIN_ROOT overrides the root.
# Usage: source out-dir.sh; OUT="$(models_make_out <Feature.tla> <Feature.cfg> [suffix])"
# It creates the folder with a plain mkdir, so runs started in the same second each get their own (-2, -3, ...).
_MODELS_HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$_MODELS_HERE/../../../../lib/run-trace/mainRoot.sh"

models_make_out() {
  local spec="$1" cfg="$2" suffix="${3:-}" root parent base n
  root="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "$_MODELS_HERE")}" || return 1
  parent="$root/output/qa-test-plan/models/$(basename "$spec" .tla)"
  base="$parent/$(date -u +%Y%m%dT%H%M%SZ)-$(basename "$cfg" .cfg)"
  mkdir -p "$parent" || return 1
  if mkdir "$base$suffix" 2>/dev/null; then printf '%s\n' "$base$suffix"; return 0; fi
  for n in $(seq 2 99); do
    if mkdir "$base-$n$suffix" 2>/dev/null; then printf '%s\n' "$base-$n$suffix"; return 0; fi
  done
  return 1
}
