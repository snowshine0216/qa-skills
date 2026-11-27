#!/usr/bin/env bash
# tests/qa_test_explore_dry.sh — explore.mjs run --dry-run (no login, no browser, no server): the plan it would run,
# Save on by default, the refusals (missing account variables, unknown environment, STOP file), and no credential
# value in any output. Run: bash tests/qa_test_explore_dry.sh
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CLI="$ROOT/skills/qa-test-explore/scripts/explore.mjs"
PASS=0; FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
RPT=2077EB09EB4C62C849138E958B2DCC89
printf 'QA_EXPLORE_TEC_L_1183620_LIBRARY_USER=user-value-never-printed\nQA_EXPLORE_TEC_L_1183620_LIBRARY_PASS=\nQA_ENV_TEC_L_1183620_LIBRARY_URL=https://lib.example.test/MicroStrategyLibrary/\nQA_LIBRARY_ADMINISTRATOR_USER=admin-user-placeholder\nQA_LIBRARY_ADMINISTRATOR_PASS=admin-pw-never-printed\n' > "$TMP/.env"
printf 'QA_EXPLORE_TEC_L_1183620_LIBRARY_USER=user-value-never-printed\nQA_EXPLORE_TEC_L_1183620_LIBRARY_PASS=\nQA_ENV_TEC_L_1183620_LIBRARY_URL=https://lib.example.test/MicroStrategyLibrary/\n' > "$TMP/noadmin.env"
printf 'OTHER=1\n' > "$TMP/empty.env"
run() { env -i PATH="$PATH" HOME="$HOME" QA_SKILLS_MAIN_ROOT="$TMP" ENV_FILE="${ENVF:-$TMP/.env}" node "$CLI" "$@"; }

echo "1. Usage"
OUT=$(run 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "Usage" && ok "no subcommand: usage, exit 2" || nok "usage (got $RC: $OUT)"

echo "2. Dry run with flags: the plan, Save on"
OUT=$(run run --env tec-l-1183620 --report "$RPT" --key BCIN-1 --dry-run 2>&1); RC=$?
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC: $OUT)"
echo "$OUT" | grep -q '"save": true' && ok "save on by default" || nok "save on by default: $OUT"
echo "$OUT" | grep -q "/app/config/6B59ABCDB05047AB8692F7C756A46ADA/B7CA92F04B9FAE8D941C3E9B7E0CD754/" && ok "boundary: the project under the report-mode app" || nok "boundary: $OUT"
echo "$OUT" | grep -q "output/qa-test-explore/BCIN-1/" && ok "run folder under output/qa-test-explore/<key>" || nok "explore dir: $OUT"
echo "$OUT" | grep -q "STOP-tec-l-1183620" && ok "names the STOP file" || nok "stop file: $OUT"
echo "$OUT" | grep -q '"emptyPassword": true' && ok "reports the empty password" || nok "empty password: $OUT"

echo "3. --no-save"
OUT=$(run run --env tec-l-1183620 --report "$RPT" --no-save --dry-run 2>&1)
echo "$OUT" | grep -q '"save": false' && ok "save off" || nok "save off: $OUT"

echo "4. Refusals"
OUT=$(ENVF="$TMP/empty.env" run run --env tec-l-1183620 --report "$RPT" --dry-run 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "QA_EXPLORE_TEC_L_1183620_LIBRARY_USER" && ok "missing account variable: exit 2, named" || nok "missing var (got $RC: $OUT)"
OUT=$(ENVF="$TMP/noadmin.env" run run --env tec-l-1183620 --report "$RPT" --dry-run 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "QA_LIBRARY_ADMINISTRATOR_USER" && echo "$OUT" | grep -q "QA_LIBRARY_ADMINISTRATOR_PASS" \
  && ok "missing admin variables (the connection sweep): exit 2, named" || nok "missing admin vars (got $RC: $OUT)"
OUT=$(run run --env tec-l-9 --report "$RPT" --dry-run 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "no report-mode app" && ok "unknown environment: exit 2" || nok "unknown env (got $RC: $OUT)"
mkdir -p "$TMP/output/qa-test-explore" && echo "stopped" > "$TMP/output/qa-test-explore/STOP-tec-l-1183620"
OUT=$(run run --env tec-l-1183620 --report "$RPT" --dry-run 2>&1); RC=$?
[ "$RC" = 3 ] && echo "$OUT" | grep -q "STOP" && ok "STOP file: exit 3" || nok "STOP (got $RC: $OUT)"
rm -f "$TMP/output/qa-test-explore/STOP-tec-l-1183620"

echo "5. --run-id: the live run reuses the dry run's id, so its folder can be stamped first"
OUT=$(run run --env tec-l-1183620 --report "$RPT" --key BCIN-1 --run-id 20261127-101500 --dry-run 2>&1); RC=$?
[ "$RC" = 0 ] && echo "$OUT" | grep -q '"exploreDir": "output/qa-test-explore/BCIN-1/20261127-101500"' && ok "given run id names the explore folder" || nok "run id (got $RC: $OUT)"
OUT=$(run run --env tec-l-1183620 --report "$RPT" --run-id ../evil --dry-run 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "run-id" && ok "bad run id: exit 2" || nok "bad run id (got $RC: $OUT)"
OUT=$(run run --env tec-l-1183620 --report "$RPT" --key ../../../../tmp/evil --dry-run 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q 'bad key' && ok "key that leaves output/: exit 2" || nok "bad key (got $RC: $OUT)"

echo "6. No credential value in any output"
ALL=$(run run --env tec-l-1183620 --report "$RPT" --dry-run 2>&1; ENVF="$TMP/empty.env" run run --env tec-l-1183620 --report "$RPT" --dry-run 2>&1)
echo "$ALL" | grep -q -e "user-value-never-printed" -e "admin-pw-never-printed" && nok "a credential was printed" || ok "no credential printed"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
