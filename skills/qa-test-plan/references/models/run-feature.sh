#!/usr/bin/env bash
# Check a feature module that EXTENDS the report working-instance base model, with the statechart skill.
# Usage: bash run-feature.sh <Feature.tla> <Feature.cfg> <view.ts> [new-out-dir]
# Without an out dir the run goes to the primary checkout's output/qa-test-plan/models/<Feature>/<UTC stamp>-<cfg>/
# (out-dir.sh), from any linked or managed worktree. The base alone: pass ReportWorkingInstance.tla, its cfg and view.ts.
# Copies the base (ReportWorkingInstance.tla, view.ts) and the feature files into <out>/src, then runs statechart
# on the copies; its report and chart land in <out>/out. STATECHART overrides the statechart command.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
usage() { echo "Usage: bash run-feature.sh <Feature.tla> <Feature.cfg> <view.ts> [new-out-dir]" >&2; exit 2; }
[ "$#" -eq 3 ] || [ "$#" -eq 4 ] || usage
SPEC="$1"; CFG="$2"; VIEW="$3"; OUT="${4:-}"
for f in "$SPEC" "$CFG" "$VIEW"; do
  [ -f "$f" ] || { echo "run-feature: $f not found" >&2; exit 2; }
done
if [ -z "$OUT" ]; then
  # shellcheck disable=SC1091
  source "$HERE/out-dir.sh"
  OUT="$(models_make_out "$SPEC" "$CFG")" || { echo "run-feature: cannot create an output folder under the main checkout; pass an out dir" >&2; exit 2; }
else
  [ -e "$OUT" ] && { echo "run-feature: $OUT exists; pass a new folder" >&2; exit 2; }
fi
STATECHART="${STATECHART:-$HOME/.claude/skills/statechart/scripts/statechart}"
mkdir -p "$OUT/src"
echo "run-feature: output in $OUT" >&2
cp "$HERE/ReportWorkingInstance.tla" "$HERE/view.ts" "$OUT/src/"
cp "$SPEC" "$CFG" "$VIEW" "$OUT/src/"
exec "$STATECHART" "$OUT/src/$(basename "$SPEC")" --config "$OUT/src/$(basename "$CFG")" --view "$OUT/src/$(basename "$VIEW")" --out "$OUT/out"
