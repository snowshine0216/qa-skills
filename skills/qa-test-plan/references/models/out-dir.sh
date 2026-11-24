#!/usr/bin/env bash
# Default output folder for run-feature.sh and dump-graph.sh: the primary checkout's
# output/qa-test-plan/models/<spec stem>/<UTC stamp><suffix>, never a worktree's or clone's own output/ (gitignored,
# deleted with the clone). QA_SKILLS_MAIN_ROOT overrides the root, as for every skill.
# Usage: source out-dir.sh; OUT="$(models_default_out <Feature.tla> [suffix])"
_MODELS_HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$_MODELS_HERE/../../../../lib/run-trace/mainRoot.sh"

models_default_out() {
  local spec="$1" suffix="${2:-}" root stem
  root="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "$_MODELS_HERE")}" || return 1
  stem="$(basename "$spec" .tla)"
  printf '%s/output/qa-test-plan/models/%s/%s%s\n' "$root" "$stem" "$(date -u +%Y%m%dT%H%M%SZ)" "$suffix"
}
