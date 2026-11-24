#!/usr/bin/env bash
# Dump the full TLC state graph of a feature module on a registered base model (registry.json).
# Usage: bash dump-graph.sh <Feature.tla> <Feature.cfg> [new-out-dir]
# The base is found from the module's EXTENDS line (resolve-base.sh): an unknown base exits 2, a candidate base
# warns on stderr.
# Without an out dir the dump goes to the primary checkout's output/qa-test-plan/models/<Feature>/<UTC stamp>-<cfg>-graph/.
# Copies the base and the feature into <out>/src and runs TLC there with -dump dot,actionlabels <out>/graph.dot.
# The cfg copy drops INVARIANT, PROPERTY, VIEW, ALIAS, POSTCONDITION and CHECK_DEADLOCK: the graph needs no
# rules, and a rule that breaks makes TLC print a trace for every breaking state. TLC's output goes to <out>/tlc.out. Exit 0 once TLC has
# explored the whole state space and exited 0. TLA2TOOLS and JAVA override the jar and java; otherwise mise provides them,
# as the statechart skill does.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
usage() { echo "Usage: bash dump-graph.sh <Feature.tla> <Feature.cfg> [new-out-dir]" >&2; exit 2; }
[ "$#" -eq 2 ] || [ "$#" -eq 3 ] || usage
SPEC="$1"; CFG="$2"; OUT="${3:-}"
for f in "$SPEC" "$CFG"; do
  [ -f "$f" ] || { echo "dump-graph: $f not found" >&2; exit 2; }
done
# shellcheck disable=SC1091
source "$HERE/resolve-base.sh"
models_resolve_base "$SPEC" || exit 2
if [ -z "$OUT" ]; then
  # shellcheck disable=SC1091
  source "$HERE/out-dir.sh"
  OUT="$(models_make_out "$SPEC" "$CFG" -graph)" || { echo "dump-graph: cannot create an output folder under the main checkout; pass an out dir" >&2; exit 2; }
  echo "dump-graph: output in $OUT" >&2
else
  [ -e "$OUT" ] && { echo "dump-graph: $OUT exists; pass a new folder" >&2; exit 2; }
fi
mkdir -p "$OUT/src" "$OUT/tmp"
OUT="$(cd "$OUT" && pwd)"

TLC_TOOL='http:tla2tools[url=https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar,checksum=sha256:936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88]@1.7.4'
JAVA_TOOL='java@temurin-25'
JAR="${TLA2TOOLS:-}"
JAVA_BIN="${JAVA:-}"
if [ -z "$JAR" ]; then
  JAR="$(MISE_CEILING_PATHS="$OUT" mise where "$TLC_TOOL" 2>/dev/null)/tla2tools.jar" \
    || { echo "dump-graph: cannot find TLC; set TLA2TOOLS to tla2tools.jar and JAVA to a java binary" >&2; exit 2; }
fi
if [ -z "$JAVA_BIN" ]; then
  JAVA_BIN="$(MISE_CEILING_PATHS="$OUT" mise which java --tool "$JAVA_TOOL" 2>/dev/null)" \
    || { echo "dump-graph: cannot find java; set JAVA to a java binary (Java 11 or later)" >&2; exit 2; }
fi

cp "$BASE_DIR/$BASE_MODULE.tla" "$SPEC" "$OUT/src/"
awk '
  /^[ \t]*(SPECIFICATION|INIT|NEXT|CONSTANTS?|INVARIANTS?|PROPERTY|PROPERTIES|VIEW|SYMMETRY|CHECK_DEADLOCK|CONSTRAINTS?|ACTION_CONSTRAINTS?|ALIAS|POSTCONDITION)([ \t]|$)/ {
    skip = ($1 ~ /^(INVARIANTS?|PROPERTY|PROPERTIES|VIEW|ALIAS|POSTCONDITION|CHECK_DEADLOCK)$/)
  }
  !skip
' "$CFG" > "$OUT/src/$(basename "$CFG")"
set +e
(
  cd "$OUT/src"
  "$JAVA_BIN" -XX:+UseParallelGC "-Djava.io.tmpdir=$OUT/tmp" -cp "$JAR" tlc2.TLC \
    -workers auto -deadlock -metadir "$OUT/meta" \
    -dump dot,actionlabels "$OUT/graph.dot" \
    -config "$(basename "$CFG")" "$(basename "$SPEC")"
) > "$OUT/tlc.out" 2>&1
TLC_EXIT=$?
set -e
if [ "$TLC_EXIT" -eq 0 ] && grep -q " 0 states left on queue" "$OUT/tlc.out" && [ -s "$OUT/graph.dot" ]; then
  exit 0
fi
echo "dump-graph: TLC did not finish the state space (exit $TLC_EXIT); the end of $OUT/tlc.out:" >&2
tail -20 "$OUT/tlc.out" >&2
exit 1
