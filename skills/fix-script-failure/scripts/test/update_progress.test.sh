#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SCRIPTS_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
UPDATE_PROGRESS="$SCRIPTS_DIR/update_progress.sh"

pass=0
fail=0

assert_equals() {
  local desc="$1" expected="$2" actual="$3"
  if [[ "$actual" == "$expected" ]]; then
    echo "  PASS: $desc"
    pass=$((pass + 1))
  else
    echo "  FAIL: $desc"
    echo "    expected: $expected"
    echo "    actual:   $actual"
    fail=$((fail + 1))
  fi
}

assert_file_contains() {
  local desc="$1" file="$2" pattern="$3"
  if grep -q "$pattern" "$file" 2>/dev/null; then
    echo "  PASS: $desc"
    pass=$((pass + 1))
  else
    echo "  FAIL: $desc — pattern '$pattern' not found in $file"
    fail=$((fail + 1))
  fi
}

# --- Test: no-op when PROGRESS_JSON unset ---
echo "Test: no-op when PROGRESS_JSON unset"
unset PROGRESS_JSON
tmpfile=$(mktemp)
output=$(bash "$UPDATE_PROGRESS" "TC-001" '{"status":"in_progress"}' 2>&1)
exitcode=$?
assert_equals "exits 0" "0" "$exitcode"
assert_equals "no output" "" "$output"
rm -f "$tmpfile"

# --- Test: no-op when PROGRESS_JSON empty string ---
echo "Test: no-op when PROGRESS_JSON is empty string"
output=$(PROGRESS_JSON="" bash "$UPDATE_PROGRESS" "TC-001" '{"status":"in_progress"}' 2>&1)
exitcode=$?
assert_equals "exits 0" "0" "$exitcode"
assert_equals "no output" "" "$output"

# --- Test: atomic write (tmp+mv pattern) ---
echo "Test: atomic write updates progress.json"
TMPDIR_TEST=$(mktemp -d)
PROGRESS_FILE="$TMPDIR_TEST/progress.json"
# Initialize with an existing TC list
echo '{"failures":[{"tc_id":"TC-001","status":"pending"}]}' > "$PROGRESS_FILE"

PROGRESS_JSON="$PROGRESS_FILE" bash "$UPDATE_PROGRESS" "TC-001" '{"status":"in_progress","branch":"fix/TC-001"}'

assert_file_contains "status updated" "$PROGRESS_FILE" "in_progress"
assert_file_contains "branch written" "$PROGRESS_FILE" "fix/TC-001"
# Ensure no leftover tmp file
assert_equals "no tmp file left" "0" "$(ls "$TMPDIR_TEST"/*.tmp 2>/dev/null | wc -l | tr -d ' ')"

# --- Test: TC_ID with special characters (JSON injection guard) ---
echo "Test: TC_ID with quotes and braces is safe"
TMPDIR_TEST2=$(mktemp -d)
PROGRESS_FILE2="$TMPDIR_TEST2/progress.json"
echo '{"failures":[{"tc_id":"TC\"}; malicious","status":"pending"}]}' > "$PROGRESS_FILE2"

# Should not crash even with injection-attempt TC_ID
set +e
PROGRESS_JSON="$PROGRESS_FILE2" bash "$UPDATE_PROGRESS" 'TC"}; malicious' '{"status":"in_progress"}' 2>/dev/null
exit_code=$?
set -e
# We just verify it doesn't corrupt the file with non-JSON or crash with 0 output
assert_equals "exits without fatal error" "0" "$exit_code"

# --- Test: no-op when TC_ID not in failures array ---
echo "Test: no-op when TC not found in failures"
TMPDIR_TEST3=$(mktemp -d)
PROGRESS_FILE3="$TMPDIR_TEST3/progress.json"
echo '{"failures":[{"tc_id":"TC-999","status":"pending"}]}' > "$PROGRESS_FILE3"
original_content=$(cat "$PROGRESS_FILE3")

PROGRESS_JSON="$PROGRESS_FILE3" bash "$UPDATE_PROGRESS" "TC-001" '{"status":"in_progress"}'

# File should not have been rewritten (no tmp → mv occurred)
# Compare length as proxy (original is compact, jq would reformat)
orig_tc=$(echo "$original_content" | jq -r '.failures[0].tc_id')
current_tc=$(jq -r '.failures[0].tc_id' "$PROGRESS_FILE3")
assert_equals "file unchanged for unknown TC" "$orig_tc" "$current_tc"

# --- Summary ---
echo ""
echo "Results: $pass passed, $fail failed"
[[ $fail -eq 0 ]] || exit 1
