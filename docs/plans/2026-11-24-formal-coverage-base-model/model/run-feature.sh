#!/usr/bin/env bash
# Check a feature module that EXTENDS the base model, with the pstack statechart skill.
# Usage: bash run-feature.sh <Feature.tla> <Feature.cfg> <view.ts> <new-out-dir>
# Copies the base (ReportWorkingInstance.tla, view.ts) and the feature files into <out>/src, then runs statechart.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SPEC="$1"; CFG="$2"; VIEW="$3"; OUT="$4"
STATECHART="${STATECHART:-$HOME/.claude/skills/statechart/scripts/statechart}"
[ -e "$OUT" ] && { echo "run-feature: $OUT exists; pass a new folder" >&2; exit 2; }
mkdir -p "$OUT/src"
cp "$HERE/ReportWorkingInstance.tla" "$HERE/view.ts" "$OUT/src/"
cp "$SPEC" "$CFG" "$VIEW" "$OUT/src/"
exec "$STATECHART" "$OUT/src/$(basename "$SPEC")" --config "$OUT/src/$(basename "$CFG")" --view "$OUT/src/$(basename "$VIEW")" --out "$OUT/out"
