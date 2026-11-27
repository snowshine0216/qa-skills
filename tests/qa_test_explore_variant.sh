#!/usr/bin/env bash
# tests/qa_test_explore_variant.sh — make_run_copy (skills/qa-test-explore/profiles/report-editor/spec/variant.sh):
# the X4 save switches are written into the run copy's config.ts and checked; the pilot's call (no save args) keeps
# SAVE_ON false; bad values are refused (return 2).
# Run: bash tests/qa_test_explore_variant.sh
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SPEC="$ROOT/skills/qa-test-explore/profiles/report-editor/spec"
# shellcheck disable=SC1091
. "$SPEC/variant.sh"
PASS=0; FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
A=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA; B=BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB

echo "1. Pilot call: save switches stay off"
make_run_copy "$SPEC" "$TMP/p" false false && ok "copy made" || nok "copy made"
grep -q '^export const SAVE_ON = false;' "$TMP/p/config.ts" && grep -qF 'export const RUN_COPIES: string[] = [];' "$TMP/p/config.ts" \
  && grep -q '^export const RUN_FOLDER = "";' "$TMP/p/config.ts" && grep -q '^export const RUN_PREFIX = "";' "$TMP/p/config.ts" \
  && ok "SAVE_ON false, no copies, no folder, no prefix" || nok "pilot defaults"
grep -qF 'export const TUNING: { [k: string]: number } = {};' "$TMP/p/config.ts" && ok "no tuning" || nok "no tuning"

echo "2. Explore call: save on, two copies, folder and prefix written"
make_run_copy "$SPEC" "$TMP/x" false false false "" true "$A,$B" "20261127-0300-r1" "XPL_20261127-0300-r1" && ok "copy made" || nok "copy made"
grep -q '^export const SAVE_ON = true;' "$TMP/x/config.ts" && ok "SAVE_ON true" || nok "SAVE_ON true"
grep -qF "export const RUN_COPIES: string[] = [\"$A\", \"$B\"];" "$TMP/x/config.ts" && ok "RUN_COPIES" || nok "RUN_COPIES: $(grep RUN_COPIES "$TMP/x/config.ts")"
grep -qF 'export const RUN_FOLDER = "20261127-0300-r1";' "$TMP/x/config.ts" && ok "RUN_FOLDER" || nok "RUN_FOLDER"
grep -qF 'export const RUN_PREFIX = "XPL_20261127-0300-r1";' "$TMP/x/config.ts" && ok "RUN_PREFIX" || nok "RUN_PREFIX"
make_run_copy "$SPEC" "$TMP/t" false false false "" true "$A" "f" "p" '{"xReady":312,"removeAll":135}' && \
  grep -qF 'export const TUNING: { [k: string]: number } = {"xReady":312,"removeAll":135};' "$TMP/t/config.ts" && ok "TUNING written (loop B)" || nok "TUNING: $(grep TUNING "$TMP/t/config.ts")"

echo "3. Bad values are refused"
make_run_copy "$SPEC" "$TMP/b1" false false false "" maybe "" "" "" 2>/dev/null; [ $? = 2 ] && ok "save not true/false" || nok "save not true/false"
make_run_copy "$SPEC" "$TMP/b2" false false false "" true "nothex" "f" "p" 2>/dev/null; [ $? = 2 ] && ok "copy not 32-hex" || nok "copy not 32-hex"
make_run_copy "$SPEC" "$TMP/b3" false false false "" true "$A" 'a"b' "p" 2>/dev/null; [ $? = 2 ] && ok "folder with a quote" || nok "folder with a quote"
make_run_copy "$SPEC" "$TMP/b4" false false false "" true "$A" "f" 'p q' 2>/dev/null; [ $? = 2 ] && ok "prefix with a space" || nok "prefix with a space"
make_run_copy "$SPEC" "$TMP/b5" false false false "" true "" "f" "p" 2>/dev/null; [ $? = 2 ] && ok "save on with no copy" || nok "save on with no copy"
make_run_copy "$SPEC" "$TMP/b6" false false false "" true "$A" "f" "p" '{"xReady":"a"}' 2>/dev/null; [ $? = 2 ] && ok "tuning not name:number" || nok "tuning not name:number"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
