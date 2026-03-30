#!/usr/bin/env bash
# tests/write_env_var.sh — Unit tests for _write_env_var and _prompt_var
# Run: bash tests/write_env_var.sh
set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

# Source functions from bin/qa-skills without triggering dispatch
_QA_SKILLS_TEST_SOURCE=1 source "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/bin/qa-skills"
set +e  # bin/qa-skills sets -euo pipefail; relax so test failures don't abort the suite

echo ""
echo "=== _write_env_var ==="

# 1. Create: var not present → appended
echo ""
echo "1. Create: var not present → appended"
T=$(mktemp); echo "OTHER=keep" > "$T"
_write_env_var "$T" "FOO" "bar"
grep -q "^FOO=" "$T"      && ok "FOO line added"    || nok "FOO line added"
grep -q "bar" "$T"         && ok "value is bar"      || nok "value is bar"
grep -q "^OTHER=keep" "$T" && ok "OTHER preserved"   || nok "OTHER preserved"
rm -f "$T"

# 2. Update: existing var → old line replaced, new value present
echo ""
echo "2. Update: existing var → line replaced"
T=$(mktemp); printf "FOO=old\nOTHER=keep\n" > "$T"
_write_env_var "$T" "FOO" "new_value"
! grep -q "old" "$T"       && ok "old value gone"    || nok "old value gone"
grep -q "new_value" "$T"   && ok "new value present" || nok "new value present"
grep -q "^OTHER=keep" "$T" && ok "OTHER preserved"   || nok "OTHER preserved"
rm -f "$T"

# 3. Special chars: | and spaces survive a bash source round-trip
echo ""
echo "3. Special chars: | and spaces survive source round-trip"
T=$(mktemp); touch "$T"
_write_env_var "$T" "TOKEN" "token|with|pipes and spaces"
grep -q "^TOKEN=" "$T" && ok "TOKEN line present" || nok "TOKEN line present"
GOT=$(bash -c "source '$T'; printf '%s' \"\$TOKEN\"")
[ "$GOT" = "token|with|pipes and spaces" ] \
  && ok "value round-trips via source" \
  || nok "value round-trips via source (got: $GOT)"
rm -f "$T"

echo ""
echo "=== _prompt_var ==="

# 4. [SET] skip: real non-placeholder value → [SET] shown, no prompt, file unchanged
echo ""
echo "4. [SET] skip: real value → [SET] shown, not prompted"
T=$(mktemp); echo "JIRA_BASE_URL=https://real-company.atlassian.net" > "$T"
OUT=$(echo "" | _prompt_var "$T" "JIRA_BASE_URL" "Atlassian URL" 2>&1)
echo "$OUT" | grep -q '\[SET\]' && ok "[SET] in output"  || nok "[SET] in output"
grep -q "real-company" "$T"     && ok "value unchanged"  || nok "value unchanged"
rm -f "$T"

# 5. Placeholder (your- hyphen): treated as placeholder, prompts, saves new value
echo ""
echo "5. Placeholder: your- (hyphen) triggers prompt, new value saved"
T=$(mktemp)
echo "RCA_ORCHESTRATOR_OWNER_API_URL=http://your-api:8070/api/jira/owner" > "$T"
OUT_F=$(mktemp)
echo "http://real-api:8070/api/jira/owner" \
  | _prompt_var "$T" "RCA_ORCHESTRATOR_OWNER_API_URL" "Owner API URL" > "$OUT_F" 2>&1
! grep -q '\[SET\]' "$OUT_F" && ok "not [SET] (was prompted)"  || nok "not [SET] (was prompted)"
grep -q "real-api" "$T"      && ok "new value saved to file"   || nok "new value saved to file"
rm -f "$T" "$OUT_F"

# 6. Regression: update when var is the ONLY line in file (grep -v exits 1 without || true)
echo ""
echo "6. Regression: update when var is only line in file"
T=$(mktemp); echo "ONLY_VAR=old_value" > "$T"
_write_env_var "$T" "ONLY_VAR" "new_value"
! grep -q "old_value" "$T"  && ok "old value replaced"   || nok "old value replaced"
grep -q "new_value" "$T"    && ok "new value written"    || nok "new value written"
rm -f "$T"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
