#!/usr/bin/env bash
# Check a feature module that EXTENDS the report working-instance base model, with the statechart skill.
# Usage: bash run-feature.sh <Feature.tla> <Feature.cfg> <view.ts> <new-out-dir>
# Copies the base (ReportWorkingInstance.tla, view.ts) and the feature files into <out>/src, then runs statechart
# on the copies; its report and chart land in <out>/out. STATECHART overrides the statechart command.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
usage() { echo "Usage: bash run-feature.sh <Feature.tla> <Feature.cfg> <view.ts> <new-out-dir>" >&2; exit 2; }
[ "$#" -eq 4 ] || usage
SPEC="$1"; CFG="$2"; VIEW="$3"; OUT="$4"
for f in "$SPEC" "$CFG" "$VIEW"; do
  [ -f "$f" ] || { echo "run-feature: $f not found" >&2; exit 2; }
done
[ -e "$OUT" ] && { echo "run-feature: $OUT exists; pass a new folder" >&2; exit 2; }
STATECHART="${STATECHART:-$HOME/.claude/skills/statechart/scripts/statechart}"
mkdir -p "$OUT/src"
cp "$HERE/ReportWorkingInstance.tla" "$HERE/view.ts" "$OUT/src/"
cp "$SPEC" "$CFG" "$VIEW" "$OUT/src/"
exec "$STATECHART" "$OUT/src/$(basename "$SPEC")" --config "$OUT/src/$(basename "$CFG")" --view "$OUT/src/$(basename "$VIEW")" --out "$OUT/out"
