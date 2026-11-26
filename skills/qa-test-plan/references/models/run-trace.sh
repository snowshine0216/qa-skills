#!/usr/bin/env bash
# Trace validation (S2 spike): ask TLC whether a feature model can show an observed run.
# Usage: bash run-trace.sh <Feature.tla> <Feature.cfg> <Top.tla> [--init NAME] [--next NAME] [--invariant NAME]
#          [--const NAME=VALUE]... [--name LABEL] [--out new-dir]
# <Top.tla> is a generated module (check-trace.mjs writes <Feature>Trace.tla, trace-from-counterexample.mjs
# writes <Feature>Witness.tla) that EXTENDS <Feature>Obs.tla, which must sit beside <Feature.tla>.
# The base is found from the feature module's EXTENDS line (resolve-base.sh). Copies the base, the feature, its
# Obs module and the top module into <out>/src and writes <Top>.cfg there: the CONSTANT lines of <Feature.cfg>
# (a --const NAME=VALUE replaces NAME's line), then INIT / NEXT / INVARIANT (defaults TraceInit, TraceNext,
# TraceNotDone). Nothing else: no SPECIFICATION, no other rule, no VIEW; TLC runs with -deadlock (no deadlock
# check), since a trace that ends is not a deadlock. TLC's output goes to <out>/tlc.out.
# For a trace module a TraceNotDone violation means ACCEPTED and a clean finish means REJECTED; the caller reads
# tlc.out (scripts/lib/formal/tlcTrace.mjs). Without --out the run goes to the primary checkout's
# output/qa-test-plan/models/<Feature>/<UTC stamp>-<LABEL>/ (out-dir.sh; LABEL defaults to "trace").
# Prints the out folder on stdout. Exit 0 when TLC gave a verdict (TLC exit 0 or 12), 1 when it did not,
# 2 on usage or layout. TLC runs one worker (TLC_WORKERS overrides it): breadth-first with one worker gives the
# shortest break path for a witness. TLA2TOOLS and JAVA override the jar and java; otherwise mise provides the same pinned
# tools as dump-graph.sh.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
usage() {
  echo "Usage: bash run-trace.sh <Feature.tla> <Feature.cfg> <Top.tla> [--init NAME] [--next NAME] [--invariant NAME] [--const NAME=VALUE]... [--name LABEL] [--out new-dir]" >&2
  exit 2
}
IDENT='^[A-Za-z][A-Za-z0-9_]*$'
POS=(); CONSTS=(); INIT="TraceInit"; NEXT="TraceNext"; INV="TraceNotDone"; LABEL="trace"; OUT=""
while [ "$#" -gt 0 ]; do
  case "$1" in --init|--next|--invariant|--const|--name|--out) [ "$#" -ge 2 ] || usage ;; esac
  case "$1" in
    --init) INIT="$2"; shift 2 ;;
    --next) NEXT="$2"; shift 2 ;;
    --invariant) INV="$2"; shift 2 ;;
    --const) CONSTS+=("$2"); shift 2 ;;
    --name) LABEL="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --*) usage ;;
    *) POS+=("$1"); shift ;;
  esac
done
[ "${#POS[@]}" -eq 3 ] || usage
SPEC="${POS[0]}"; CFG="${POS[1]}"; TOP="${POS[2]}"
OBS="${SPEC%.tla}Obs.tla"
for name in "$INIT" "$NEXT" "$INV"; do
  [[ "$name" =~ $IDENT ]] || { echo "run-trace: \"$name\" is not a TLA+ name" >&2; exit 2; }
done
[[ "$LABEL" =~ ^[A-Za-z][A-Za-z0-9_-]*$ ]] || { echo "run-trace: --name wants letters, digits, _ or -, got \"$LABEL\"" >&2; exit 2; }
NAMES=""
for c in ${CONSTS[@]+"${CONSTS[@]}"}; do
  [[ "$c" =~ ^[A-Za-z][A-Za-z0-9_]*=[A-Za-z0-9_]+$ ]] || { echo "run-trace: --const wants NAME=VALUE (a number, TRUE, FALSE or a name), got \"$c\"" >&2; exit 2; }
  NAMES="$NAMES ${c%%=*}"
done
for f in "$SPEC" "$CFG" "$OBS" "$TOP"; do
  [ -f "$f" ] || { echo "run-trace: $f not found" >&2; exit 2; }
done
# shellcheck disable=SC1091
source "$HERE/resolve-base.sh"
models_resolve_base "$SPEC" || exit 2
if [ -z "$OUT" ]; then
  # shellcheck disable=SC1091
  source "$HERE/out-dir.sh"
  OUT="$(models_make_out "$SPEC" "$LABEL")" || { echo "run-trace: cannot create an output folder under the main checkout; pass --out" >&2; exit 2; }
else
  [ -e "$OUT" ] && { echo "run-trace: $OUT exists; pass a new folder" >&2; exit 2; }
fi
mkdir -p "$OUT/src" "$OUT/tmp"
OUT="$(cd "$OUT" && pwd)"
echo "run-trace: output in $OUT" >&2

TLC_TOOL='http:tla2tools[url=https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar,checksum=sha256:936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88]@1.7.4'
JAVA_TOOL='java@temurin-25'
JAR="${TLA2TOOLS:-}"
JAVA_BIN="${JAVA:-}"
if [ -z "$JAR" ]; then
  JAR="$(MISE_CEILING_PATHS="$OUT" mise where "$TLC_TOOL" 2>/dev/null)/tla2tools.jar" \
    || { echo "run-trace: cannot find TLC; set TLA2TOOLS to tla2tools.jar and JAVA to a java binary" >&2; exit 2; }
fi
if [ -z "$JAVA_BIN" ]; then
  JAVA_BIN="$(MISE_CEILING_PATHS="$OUT" mise which java --tool "$JAVA_TOOL" 2>/dev/null)" \
    || { echo "run-trace: cannot find java; set JAVA to a java binary (Java 11 or later)" >&2; exit 2; }
fi

TOP_NAME="$(basename "$TOP" .tla)"
cp "$BASE_DIR/$BASE_MODULE.tla" "$SPEC" "$OBS" "$TOP" "$OUT/src/"
# Keep only the CONSTANT sections, minus the overridden names, then add the overrides and the trace operators.
# Leading blanks go before the split: an indented line of a multi-line CONSTANTS block would give an empty first word.
awk -v names="$NAMES" '
  BEGIN { n = split(names, list, " "); for (k = 1; k <= n; k++) drop[list[k]] = 1 }
  /^[ \t]*(SPECIFICATION|INIT|NEXT|CONSTANTS?|INVARIANTS?|PROPERTY|PROPERTIES|VIEW|SYMMETRY|CHECK_DEADLOCK|CONSTRAINTS?|ACTION_CONSTRAINTS?|ALIAS|POSTCONDITION)([ \t]|$)/ {
    keep = ($1 ~ /^CONSTANTS?$/)
  }
  keep {
    line = $0; sub(/^[ \t]*CONSTANTS?[ \t]*/, "", line); sub(/^[ \t]+/, "", line); split(line, words, /[ \t=<]+/)
    if (!(words[1] in drop)) print
  }
' "$CFG" > "$OUT/src/$TOP_NAME.cfg"
for c in ${CONSTS[@]+"${CONSTS[@]}"}; do printf 'CONSTANT %s = %s\n' "${c%%=*}" "${c#*=}" >> "$OUT/src/$TOP_NAME.cfg"; done
printf 'INIT %s\nNEXT %s\nINVARIANT %s\n' "$INIT" "$NEXT" "$INV" >> "$OUT/src/$TOP_NAME.cfg"

set +e
(
  cd "$OUT/src"
  "$JAVA_BIN" -XX:+UseParallelGC "-Djava.io.tmpdir=$OUT/tmp" -cp "$JAR" tlc2.TLC \
    -workers "${TLC_WORKERS:-1}" -deadlock -metadir "$OUT/meta" -config "$TOP_NAME.cfg" "$TOP_NAME.tla"
) > "$OUT/tlc.out" 2>&1
TLC_EXIT=$?
set -e
printf '%s\n' "$OUT"
if [ "$TLC_EXIT" -eq 0 ] || [ "$TLC_EXIT" -eq 12 ]; then exit 0; fi
echo "run-trace: TLC gave no verdict (exit $TLC_EXIT); the end of $OUT/tlc.out:" >&2
tail -20 "$OUT/tlc.out" >&2
exit 1
