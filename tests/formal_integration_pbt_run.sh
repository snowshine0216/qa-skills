#!/usr/bin/env bash
# tests/formal_integration_pbt_run.sh — tests for docs/plans/2026-11-25-formal-integration/pbt/run.sh in DRY_RUN
# mode (no login, no browser, no Bombadil): input checks, the start URL and boundary per mode, the run copy's
# switches, and that no credential value reaches the output.
# Run: bash tests/formal_integration_pbt_run.sh
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="$ROOT/docs/plans/2026-11-25-formal-integration/pbt/run.sh"

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
APP=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
RPT=BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB
PRJ=CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC
printf 'T32_LIB="https://lib.example.test/MicroStrategyLibrary/"\nT32_USER=lane-user-value\nT32_PASS=pw-value-never-printed\n' > "$TMP/.env"
run() { env -i PATH="$PATH" HOME="$HOME" DRY_RUN=1 ENV_FILE="$TMP/.env" LIB_VAR=T32_LIB USER_VAR=T32_USER PASS_VAR=T32_PASS PROJECT="$PRJ" "$@"; }

echo ""
echo "1. Missing arguments: usage, exit 2"
OUT=$(run bash "$SCRIPT" 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "Usage" && ok "usage, exit 2" || nok "usage, exit 2 (got $RC: $OUT)"

echo ""
echo "2. Report mode: direct /edit start under the app, boundary on the report's prefix, switches off"
OUT=$(run APP="$APP" bash "$SCRIPT" "$TMP/out1" "$TMP/prof" "$RPT" 2>&1); RC=$?
LIB=https://lib.example.test/MicroStrategyLibrary
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC: $OUT)"
echo "$OUT" | grep -qx "start: $LIB/app/config/$APP/$PRJ/$RPT/K53--K46/edit" && ok "start URL" || nok "start URL: $OUT"
echo "$OUT" | grep -qx "allow-url: $LIB/app/config/$APP/$PRJ/$RPT\*" && ok "boundary" || nok "boundary: $OUT"
grep -q '^export const ABLE_TO_FAIL = false;' "$TMP/out1/spec/config.ts" && grep -q '^export const CLOSE_DONT_SAVE = false;' "$TMP/out1/spec/config.ts" \
  && ok "run copy: switches off" || nok "run copy: switches off"
[ -f "$TMP/out1/spec/spec.ts" ] && [ ! -f "$TMP/out1/spec/exports.check.ts" ] && ok "run copy: spec modules only" || nok "run copy: spec modules only"

echo ""
echo "3. Grid mode (able-to-fail): default application URL, ABLE_TO_FAIL on, APP not needed"
OUT=$(run MODE=grid bash "$SCRIPT" "$TMP/out2" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC: $OUT)"
echo "$OUT" | grep -qx "start: $LIB/app/$PRJ/$RPT/K53--K46/edit" && ok "start URL" || nok "start URL: $OUT"
echo "$OUT" | grep -qx "allow-url: $LIB/app/$PRJ/$RPT\*" && ok "boundary" || nok "boundary: $OUT"
grep -q '^export const ABLE_TO_FAIL = true;' "$TMP/out2/spec/config.ts" && ok "run copy: ABLE_TO_FAIL on" || nok "run copy: ABLE_TO_FAIL on"

echo ""
echo "4. CLOSE_DONT_SAVE=1 sets the switch in the run copy"
OUT=$(run APP="$APP" CLOSE_DONT_SAVE=1 bash "$SCRIPT" "$TMP/out3" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 0 ] && grep -q '^export const CLOSE_DONT_SAVE = true;' "$TMP/out3/spec/config.ts" && ok "switch on" || nok "switch on (got $RC: $OUT)"

echo ""
echo "4b. MODEL_OBS=1 wires the modelObs extractor (T3.4) and copies observe-dom.js into the run copy"
OUT=$(run APP="$APP" MODEL_OBS=1 bash "$SCRIPT" "$TMP/out10" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 0 ] && grep -q '^export const MODEL_OBS = true;' "$TMP/out10/spec/config.ts" && ok "MODEL_OBS on" || nok "MODEL_OBS on (got $RC: $OUT)"
[ -f "$TMP/out10/spec/observe-dom.js" ] && grep -q 'from "./observe-dom.js"' "$TMP/out10/spec/modelObs.ts" \
  && ok "run copy: observe-dom.js next to modelObs.ts" || nok "run copy: observe-dom.js import"
grep -q '^export const MODEL_OBS = false;' "$TMP/out1/spec/config.ts" && ok "MODEL_OBS off by default" || nok "MODEL_OBS off by default"

echo ""
echo "4c. FOCUS=<catalog actions> sets the action focus; an unknown name is refused"
OUT=$(run APP="$APP" FOCUS=chipX,undoRedo,removeAll bash "$SCRIPT" "$TMP/out11" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 0 ] && grep -q '^export const FOCUS: string\[\] = \["chipX", "undoRedo", "removeAll"\];' "$TMP/out11/spec/config.ts" \
  && ok "FOCUS in the run copy" || nok "FOCUS in the run copy (got $RC: $OUT; $(grep FOCUS "$TMP/out11/spec/config.ts"))"
grep -q '^export const FOCUS: string\[\] = \[\];' "$TMP/out1/spec/config.ts" && ok "FOCUS empty by default" || nok "FOCUS empty by default"
OUT=$(run APP="$APP" FOCUS=chipX,saveAs bash "$SCRIPT" "$TMP/out12" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "saveAs" && ok "unknown focus action refused" || nok "unknown focus action (got $RC: $OUT)"

echo ""
echo "4d. NEW=1 (F7): the never-saved blank report start, boundary on the template's path"
OUT=$(run APP="$APP" NEW=1 bash "$SCRIPT" "$TMP/out13" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 0 ] && echo "$OUT" | grep -qx "start: $LIB/app/config/$APP/$PRJ/$RPT/edit?isNew=true" && ok "blank-report start" || nok "blank-report start (got $RC: $OUT)"
echo "$OUT" | grep -qx "allow-url: $LIB/app/config/$APP/$PRJ/$RPT\*" && ok "blank-report boundary" || nok "blank-report boundary: $OUT"

echo ""
echo "4e. Round 2: the network seams are focus names; CLOSE_DONT_SAVE after a direct /edit start adds the exact Library home"
OUT=$(run APP="$APP" FOCUS=chipX,failTemplateUpdate,slowTemplateUpdate bash "$SCRIPT" "$TMP/out14" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 0 ] && grep -q '^export const FOCUS: string\[\] = \["chipX", "failTemplateUpdate", "slowTemplateUpdate"\];' "$TMP/out14/spec/config.ts" \
  && ok "seam focus names accepted" || nok "seam focus names (got $RC: $OUT)"
echo "$OUT" | grep -q "^allow-url: .*/app\$" && nok "no home without CLOSE_DONT_SAVE" || ok "no home without CLOSE_DONT_SAVE"
OUT=$(run APP="$APP" CLOSE_DONT_SAVE=1 bash "$SCRIPT" "$TMP/out15" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 0 ] && echo "$OUT" | grep -qx "allow-url: $LIB/app/config/$APP/$PRJ/$RPT\*" && echo "$OUT" | grep -qx "allow-url: $LIB/app" \
  && ok "CLOSE_DONT_SAVE: report prefix and the exact home path" || nok "CLOSE_DONT_SAVE boundary (got $RC: $OUT)"
OUT=$(run APP="$APP" FOCUS=createBlankReport bash "$SCRIPT" "$TMP/out16" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "createBlankReport still refused" || nok "createBlankReport (got $RC: $OUT)"

echo ""
echo "5. Refused inputs: exit 2"
OUT=$(run bash "$SCRIPT" "$TMP/out4" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "APP" && ok "report mode without APP" || nok "report mode without APP (got $RC: $OUT)"
OUT=$(run APP="$APP" bash "$SCRIPT" "$TMP/out5" "$TMP/prof" "not-an-id" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "report id that is not a 32-hex id" || nok "bad report id (got $RC: $OUT)"
OUT=$(run APP="$APP" MODE=consume bash "$SCRIPT" "$TMP/out6" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "unknown MODE" || nok "unknown MODE (got $RC: $OUT)"
OUT=$(run APP="$APP" USER_VAR=T32_MISSING bash "$SCRIPT" "$TMP/out7" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "T32_MISSING" && ok "account variable not in ENV_FILE (named, not printed)" || nok "missing account variable (got $RC: $OUT)"
# ENV_FILE unset: the runner falls back to the primary checkout's .env (a linked worktree has none); it then names
# the missing account variable instead of asking for ENV_FILE.
OUT=$(env -i PATH="$PATH" HOME="$HOME" DRY_RUN=1 LIB_VAR=T32_LIB USER_VAR=T32_USER PASS_VAR=T32_PASS PROJECT="$PRJ" APP="$APP" bash "$SCRIPT" "$TMP/out8" "$TMP/prof" "$RPT" 2>&1); RC=$?
[ "$RC" = 2 ] && ! echo "$OUT" | grep -q "set ENV_FILE" && echo "$OUT" | grep -q "T32_LIB\|T32_USER" && ok "ENV_FILE defaults to the primary checkout .env" || nok "ENV_FILE default (got $RC: $OUT)"

echo ""
echo "6. A debugging port already in use (an orphan Chrome held 9343 through runs r1-r6): exit 2"
python3 -u -m http.server 0 --bind 127.0.0.1 > "$TMP/http.log" 2>&1 &
HTTP_PID=$!
for _ in $(seq 1 50); do grep -q "port" "$TMP/http.log" && break; sleep 0.1; done
BUSY_PORT=$(grep -oE 'port [0-9]+' "$TMP/http.log" | head -1 | cut -d' ' -f2)
OUT=$(run APP="$APP" PORT="$BUSY_PORT" bash "$SCRIPT" "$TMP/out9" "$TMP/prof" "$RPT" 2>&1); RC=$?
kill "$HTTP_PID" 2>/dev/null
[ "$RC" = 2 ] && echo "$OUT" | grep -q "in use" && ok "port in use refused" || nok "port in use (port $BUSY_PORT, got $RC: $OUT)"

echo ""
echo "6b. X9b: the dry run creates the profile root (cdp-login.mjs writes bombadil-t32.pid there; attempt 1 had none)"
OUT=$(run APP="$APP" bash "$SCRIPT" "$TMP/out17" "$TMP/profnew/root" "$RPT" 2>&1); RC=$?
[ "$RC" = 0 ] && [ -d "$TMP/profnew/root" ] && ok "profile root created" || nok "profile root created (got $RC: $OUT)"

# A stand-in for node: as cdp-login.mjs, it starts a Chrome-like process on --user-data-dir=<profile> and prints the
# login result, but writes no pid file (attempt 1: the write failed, and run.sh left Chrome on port 9343).
mkdir -p "$TMP/bin"
cat > "$TMP/bin/node" <<'SH'
#!/usr/bin/env bash
python3 -c 'import time; time.sleep(60)' "--user-data-dir=$3" >/dev/null 2>&1 &
echo "$!" > "$FAKE_PID_OUT"
echo "{\"loggedIn\":true,\"editor\":${FAKE_EDITOR:-false}}"
SH
chmod +x "$TMP/bin/node"
FREE_PORT=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
live() { run DRY_RUN=0 PATH="$TMP/bin:$PATH" PORT="$FREE_PORT" BOMBADIL=true FAKE_PID_OUT="$TMP/fake.pid" "$@"; }
gone() { ! kill -0 "$(cat "$TMP/fake.pid")" 2>/dev/null; }

echo ""
echo "6c. X9b: the editor did not load and there is no pid file: run.sh still stops the Chrome on its profile"
OUT=$(live MODE=grid bash "$SCRIPT" "$TMP/out18" "$TMP/prof18" "$RPT" 2>&1); RC=$?
[ "$RC" = 1 ] && echo "$OUT" | grep -q "did not load" && ok "no exploration, exit 1" || nok "no exploration (got $RC: $OUT)"
gone && ok "Chrome stopped by its profile" || { nok "Chrome left running"; kill "$(cat "$TMP/fake.pid")" 2>/dev/null; }

echo ""
echo "6d. X9b: a finished run with no pid file stops the Chrome on its profile too"
OUT=$(live MODE=grid FAKE_EDITOR=true bash "$SCRIPT" "$TMP/out19" "$TMP/prof19" "$RPT" 2>&1); RC=$?
echo "$OUT" | grep -q "\[t32\] exit 0" && ok "explore ran (stub)" || nok "explore ran (got $RC: $OUT)"
gone && ok "Chrome stopped by its profile" || { nok "Chrome left running"; kill "$(cat "$TMP/fake.pid")" 2>/dev/null; }

echo ""
echo "7. No credential value in any output"
ALL=$(for d in "$TMP"/out*; do cat "$d"/* 2>/dev/null; done; run APP="$APP" bash "$SCRIPT" "$TMP/out8" "$TMP/prof" "$RPT" 2>&1)
echo "$ALL" | grep -q -e "pw-value-never-printed" -e "lane-user-value" && nok "a credential value was printed" || ok "no credential value printed"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
