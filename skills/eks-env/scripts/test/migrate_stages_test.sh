#!/usr/bin/env bash
# Unit tests for migrate-stages.sh — stages_init, begin_stage, end_stage, skip_stage.
# These helpers have zero direct test coverage; this file fills that gap.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STAGES_LIB="$HERE/../lib/migrate-stages.sh"
# shellcheck source=../lib/migrate-stages.sh
source "$STAGES_LIB"

pass=0
fail=0

trim() { echo "$1" | tr -d ' '; }

assert_eq() {
  local got; got=$(trim "$1")
  local want="$2" name="$3"
  if [[ "$got" == "$want" ]]; then
    echo "PASS $name"
    pass=$((pass+1))
  else
    echo "FAIL $name: got='$got' want='$want'"
    fail=$((fail+1))
  fi
}

assert_contains() {
  local haystack="$1" needle="$2" name="$3"
  if [[ "$haystack" == *"$needle"* ]]; then
    echo "PASS $name"
    pass=$((pass+1))
  else
    echo "FAIL $name: '$needle' not in '$haystack'"
    fail=$((fail+1))
  fi
}

assert_file_contains() {
  local file="$1" needle="$2" name="$3"
  if grep -qF "$needle" "$file"; then
    echo "PASS $name"
    pass=$((pass+1))
  else
    echo "FAIL $name: '$needle' not found in $file"
    fail=$((fail+1))
  fi
}

# ---------- Test 1: stages_init creates TSV with header ----------
tmp=$(mktemp -d)
stages_init "$tmp"
assert_eq "$STAGES_TSV" "$tmp/.stages.tsv" "stages_init sets STAGES_TSV"
assert_file_contains "$STAGES_TSV" "phase_id" "stages_init writes header"
assert_file_contains "$STAGES_TSV" "duration_ms" "stages_init header has duration_ms col"
assert_file_contains "$STAGES_TSV" "summary" "stages_init header has summary col"
# Only the header line should be present (wc -l == 1)
lines=$(wc -l < "$STAGES_TSV")
assert_eq "$lines" "1" "stages_init TSV has exactly 1 line (header only)"
rm -rf "$tmp"

# ---------- Test 2: begin_stage returns ISO + epoch-ms ----------
tmp=$(mktemp -d)
stages_init "$tmp"
result=$(begin_stage 0 auth)
iso=$(echo "$result" | awk '{print $1}')
ms=$(echo "$result" | awk '{print $2}')
# ISO must match YYYY-MM-DDTHH:MM:SSZ
[[ "$iso" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]] \
  && assert_eq "ok" "ok" "begin_stage returns ISO timestamp" \
  || assert_eq "ok" "fail" "begin_stage returns ISO timestamp (got='$iso')"
# epoch ms must be 13 digits and numeric
[[ "$ms" =~ ^[0-9]{13}$ ]] \
  && assert_eq "ok" "ok" "begin_stage returns 13-digit epoch_ms" \
  || assert_eq "ok" "fail" "begin_stage returns 13-digit epoch_ms (got='$ms')"
rm -rf "$tmp"

# ---------- Test 3: end_stage appends a row; fields correct ----------
tmp=$(mktemp -d)
stages_init "$tmp"
read iso ms <<< "$(begin_stage 1 discovery)"
end_stage 1 discovery "$iso" "$ms" pass "test summary"
# Row count should now be 2 (header + 1 data row)
lines=$(wc -l < "$STAGES_TSV")
assert_eq "$lines" "2" "end_stage appends one data row"
row=$(awk 'NR==2' "$STAGES_TSV")
assert_contains "$row" "1" "end_stage row has phase_id=1"
assert_contains "$row" "discovery" "end_stage row has name=discovery"
assert_contains "$row" "pass" "end_stage row has status=pass"
assert_contains "$row" "test summary" "end_stage row has summary"
rm -rf "$tmp"

# ---------- Test 4: end_stage duration is non-negative ----------
tmp=$(mktemp -d)
stages_init "$tmp"
read iso ms <<< "$(begin_stage 2 pull-tanzu)"
end_stage 2 pull-tanzu "$iso" "$ms" pass "pulled"
duration=$(awk -F'\t' 'NR==2 {print $6}' "$STAGES_TSV")
[[ "$duration" -ge 0 ]] 2>/dev/null \
  && assert_eq "ok" "ok" "end_stage duration_ms is non-negative" \
  || assert_eq "ok" "fail" "end_stage duration_ms is non-negative (got='$duration')"
rm -rf "$tmp"

# ---------- Test 5: end_stage strips tabs from summary ----------
tmp=$(mktemp -d)
stages_init "$tmp"
read iso ms <<< "$(begin_stage 3 snapshot-eks)"
end_stage 3 snapshot-eks "$iso" "$ms" fail "col1	col2	col3"
row=$(awk 'NR==2' "$STAGES_TSV")
# The tab characters in the summary should be replaced by spaces, not create new columns
cols=$(echo "$row" | awk -F'\t' '{print NF}')
assert_eq "$cols" "7" "end_stage strips tabs in summary (TSV stays 7 columns)"
rm -rf "$tmp"

# ---------- Test 6: skip_stage appends a skipped row ----------
tmp=$(mktemp -d)
stages_init "$tmp"
skip_stage 4b web-rename "no tanzu-named persist file present"
lines=$(wc -l < "$STAGES_TSV")
assert_eq "$lines" "2" "skip_stage appends one data row"
row=$(awk 'NR==2' "$STAGES_TSV")
assert_contains "$row" "4b" "skip_stage row has phase_id=4b"
assert_contains "$row" "skipped" "skip_stage row has status=skipped"
assert_contains "$row" "no tanzu-named" "skip_stage row has reason"
rm -rf "$tmp"

# ---------- Test 8: end_stage with broken _epoch_ms still writes the row ----------
# Simulate what happened in the cainb run: _epoch_ms returns non-numeric output.
tmp=$(mktemp -d)
stages_init "$tmp"
_epoch_ms() { echo "not-a-number"; }   # override for this test block
read iso _ms <<< "$(begin_stage 5 push-rollout)"
end_stage 5 push-rollout "$iso" "not-a-number" pass "broken epoch guard test"
lines=$(wc -l < "$STAGES_TSV")
assert_eq "$lines" "2" "end_stage appends row even with non-numeric epoch"
row=$(awk 'NR==2' "$STAGES_TSV")
assert_contains "$row" "pass" "end_stage row status=pass with broken epoch"
duration=$(awk -F'\t' 'NR==2 {print $6}' "$STAGES_TSV")
assert_eq "$duration" "0" "end_stage duration=0 when epoch is non-numeric"
# Restore _epoch_ms
_epoch_ms() {
  local t
  t=$(date +%s%3N 2>/dev/null)
  [[ "$t" =~ ^[0-9]+$ ]] && echo "$t" || echo $(( $(date +%s) * 1000 ))
}
rm -rf "$tmp"

echo
echo "summary: $pass passed, $fail failed"
exit $fail
