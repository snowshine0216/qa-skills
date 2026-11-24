#!/usr/bin/env bash
# Check a feature module that EXTENDS a registered base model (registry.json), with the statechart skill.
# Usage: bash run-feature.sh <Feature.tla> <Feature.cfg> <view.ts> [new-out-dir] [--purpose <p>] [--feature-dir <dir>]
# The base is found from the module's EXTENDS line (resolve-base.sh): an unknown base exits 2, a candidate base
# warns on stderr. The base alone: pass its own module, cfg and view (in report-editor/, for example).
# Without an out dir the run goes to the primary checkout's output/qa-test-plan/models/<Feature>/<UTC stamp>-<cfg>/
# (out-dir.sh), from any linked or managed worktree. Copies the base module and view and the feature files into
# <out>/src, then runs statechart on the copies; its report and chart land in <out>/out. STATECHART overrides the
# statechart command.
# After statechart, whatever its exit, it writes <out>/run.json (formal-tlc-run/v1, scripts/lib/formal/) and, when
# the run belongs to a feature folder, appends a pointer to <feature-dir>/formal/runs.jsonl. The feature folder is
# inferred for a module in <feature-dir>/model/; --feature-dir sets it (the able-to-fail copy lives outside model/).
# --purpose is check (default), able-to-fail or base (default for the base module itself). The exit is statechart's.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
usage() {
  echo "Usage: bash run-feature.sh <Feature.tla> <Feature.cfg> <view.ts> [new-out-dir] [--purpose check|able-to-fail|base] [--feature-dir <dir>]" >&2
  exit 2
}
POS=(); PURPOSE=""; FEATURE_DIR=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --purpose) [ "$#" -ge 2 ] || usage; PURPOSE="$2"; shift 2 ;;
    --feature-dir) [ "$#" -ge 2 ] || usage; FEATURE_DIR="$2"; shift 2 ;;
    --*) usage ;;
    *) POS+=("$1"); shift ;;
  esac
done
[ "${#POS[@]}" -eq 3 ] || [ "${#POS[@]}" -eq 4 ] || usage
SPEC="${POS[0]}"; CFG="${POS[1]}"; VIEW="${POS[2]}"; OUT="${POS[3]:-}"
case "$PURPOSE" in
  ""|check|able-to-fail|base) ;;
  *) echo "run-feature: --purpose must be check, able-to-fail or base (got $PURPOSE)" >&2; exit 2 ;;
esac
[ -z "$FEATURE_DIR" ] || [ -d "$FEATURE_DIR" ] || { echo "run-feature: --feature-dir $FEATURE_DIR is not a folder" >&2; exit 2; }
for f in "$SPEC" "$CFG" "$VIEW"; do
  [ -f "$f" ] || { echo "run-feature: $f not found" >&2; exit 2; }
done
# shellcheck disable=SC1091
source "$HERE/resolve-base.sh"
models_resolve_base "$SPEC" || exit 2
if [ -z "$OUT" ]; then
  # shellcheck disable=SC1091
  source "$HERE/out-dir.sh"
  OUT="$(models_make_out "$SPEC" "$CFG")" || { echo "run-feature: cannot create an output folder under the main checkout; pass an out dir" >&2; exit 2; }
else
  [ -e "$OUT" ] && { echo "run-feature: $OUT exists; pass a new folder" >&2; exit 2; }
fi
STATECHART="${STATECHART:-$HOME/.claude/skills/statechart/scripts/statechart}"
now_ms() { "${NODE:-node}" -e 'process.stdout.write(String(Date.now()))'; }
mkdir -p "$OUT/src"
echo "run-feature: output in $OUT (base $BASE_ID, contract $BASE_CONTRACT)" >&2
cp "$BASE_DIR/$BASE_MODULE.tla" "$BASE_DIR/$BASE_VIEW" "$OUT/src/"
cp "$SPEC" "$CFG" "$VIEW" "$OUT/src/"
STARTED="$(now_ms)"
set +e
"$STATECHART" "$OUT/src/$(basename "$SPEC")" --config "$OUT/src/$(basename "$CFG")" --view "$OUT/src/$(basename "$VIEW")" --out "$OUT/out"
RC=$?
set -e
ENDED="$(now_ms)"
RECORD=(--out "$OUT" --spec "$SPEC" --cfg "$CFG" --surface "$BASE_ID" --base-module "$BASE_MODULE" --base-dir "$BASE_DIR"
  --exit "$RC" --started-at "$STARTED" --ended-at "$ENDED")
[ -z "$PURPOSE" ] || RECORD+=(--purpose "$PURPOSE")
[ -z "$FEATURE_DIR" ] || RECORD+=(--feature-dir "$FEATURE_DIR")
"${NODE:-node}" "$HERE/../../scripts/lib/formal/write-tlc-run.mjs" "${RECORD[@]}" \
  || echo "run-feature: warning: no run record written (see above); statechart's exit stands" >&2
exit "$RC"
