#!/usr/bin/env bash
# Run TLC once on a feature module (on a registered base, registry.json) with a cfg as written.
# Usage: bash run-tlc.sh <Feature.tla> <cfg> <new-out-dir>
# scripts/assumption-sweep.mjs calls it once per TLC run of a sweep, with a cfg it generated. The base is found from
# the module's EXTENDS line (resolve-base.sh). Copies the base, the feature module and the cfg into <out>/src and
# runs TLC there; its output goes to <out>/tlc.out. No -continue (TLC 1.7.4 prints a trace for every breaking state
# with it, and crashes on the pilot): TLC stops at the first break, and the caller drops that rule and runs again.
# One worker (TLC_WORKERS overrides it): breadth first, so the printed path is a shortest one. The deadlock check
# is the cfg's (CHECK_DEADLOCK). TLA2TOOLS and JAVA override the jar and java; otherwise mise provides the same
# pinned tools as dump-graph.sh.
# Exit 0 when TLC gave a verdict (TLC exit 0, 11 deadlock or 12 broken invariant), 1 when it did not, 2 on usage
# or layout.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
usage() { echo "Usage: bash run-tlc.sh <Feature.tla> <cfg> <new-out-dir>" >&2; exit 2; }
[ "$#" -eq 3 ] || usage
SPEC="$1"; CFG="$2"; OUT="$3"
for f in "$SPEC" "$CFG"; do
  [ -f "$f" ] || { echo "run-tlc: $f not found" >&2; exit 2; }
done
[ -e "$OUT" ] && { echo "run-tlc: $OUT exists; pass a new folder" >&2; exit 2; }
# shellcheck disable=SC1091
source "$HERE/resolve-base.sh"
models_resolve_base "$SPEC" || exit 2
mkdir -p "$OUT/src" "$OUT/tmp"
OUT="$(cd "$OUT" && pwd)"

TLC_TOOL='http:tla2tools[url=https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar,checksum=sha256:936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88]@1.7.4'
JAVA_TOOL='java@temurin-25'
JAR="${TLA2TOOLS:-}"
JAVA_BIN="${JAVA:-}"
if [ -z "$JAR" ]; then
  JAR="$(MISE_CEILING_PATHS="$OUT" mise where "$TLC_TOOL" 2>/dev/null)/tla2tools.jar" \
    || { echo "run-tlc: cannot find TLC; set TLA2TOOLS to tla2tools.jar and JAVA to a java binary" >&2; exit 2; }
fi
if [ -z "$JAVA_BIN" ]; then
  JAVA_BIN="$(MISE_CEILING_PATHS="$OUT" mise which java --tool "$JAVA_TOOL" 2>/dev/null)" \
    || { echo "run-tlc: cannot find java; set JAVA to a java binary (Java 11 or later)" >&2; exit 2; }
fi

cp "$BASE_DIR/$BASE_MODULE.tla" "$SPEC" "$CFG" "$OUT/src/"
set +e
(
  cd "$OUT/src"
  "$JAVA_BIN" -XX:+UseParallelGC "-Djava.io.tmpdir=$OUT/tmp" -cp "$JAR" tlc2.TLC \
    -workers "${TLC_WORKERS:-1}" -metadir "$OUT/meta" -config "$(basename "$CFG")" "$(basename "$SPEC")"
) > "$OUT/tlc.out" 2>&1
TLC_EXIT=$?
set -e
rm -rf "$OUT/meta" "$OUT/tmp"
case "$TLC_EXIT" in 0|11|12) exit 0 ;; esac
echo "run-tlc: TLC gave no verdict (exit $TLC_EXIT); the end of $OUT/tlc.out:" >&2
tail -20 "$OUT/tlc.out" >&2
exit 1
