#!/usr/bin/env bash
# Tests for lint_run_dir.sh — the per-TC artifact guard invoked by fix-batch
# at the end of each TC iteration. The guard fails if a run dir was marked
# completed but is missing required artifacts (init.json, fix_plan.json,
# iteration history with commitSha, wdio_raw.txt without a Failed Summary).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SCRIPTS_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
LINT="$SCRIPTS_DIR/lint_run_dir.sh"

pass=0
fail=0

_CLEANUP_DIRS=()
_cleanup() { rm -rf "${_CLEANUP_DIRS[@]}" 2>/dev/null || true; }
trap _cleanup EXIT INT TERM

assert_exit_code() {
  local desc="$1" expected="$2" actual="$3"
  if [[ "$actual" == "$expected" ]]; then
    echo "  PASS: $desc"
    pass=$((pass + 1))
  else
    echo "  FAIL: $desc — expected exit $expected, got $actual"
    fail=$((fail + 1))
  fi
}

assert_contains() {
  local desc="$1" needle="$2" haystack="$3"
  if echo "$haystack" | grep -qF "$needle"; then
    echo "  PASS: $desc"
    pass=$((pass + 1))
  else
    echo "  FAIL: $desc — output did not contain: $needle"
    echo "    actual: $haystack"
    fail=$((fail + 1))
  fi
}

make_run_dir() {
  local dir="$1"
  mkdir -p "$dir/context"
  jq -n --arg tc "$2" '{tcId: $tc, specFile: "x.spec.js", errorMsg: "e", branch: "fix/x", specRepo: ""}' \
    > "$dir/context/init.json"
  jq -n '{current: 0, max: 3, history: []}' > "$dir/context/iteration.json"
}

# --- 1. completed outcome with full artifacts → exit 0 ---
echo "Test: completed outcome with all required artifacts → exit 0"
TMP1=$(mktemp -d); _CLEANUP_DIRS+=("$TMP1")
RD1="$TMP1/run"
make_run_dir "$RD1" "TC-1"
jq -n '{errorType: "stale-locator", strategy: "update", targetFile: "p.js", locatorSnippet: "x", oldValue: "a", newValue: "b", rationale: "r", confidence: 0.8}' \
  > "$RD1/context/fix_plan.json"
jq -n '{current: 1, max: 3, history: [{iteration: 0, plan: {strategy: "u"}, commitSha: "abc1234"}]}' \
  > "$RD1/context/iteration.json"
echo "All specs passed" > "$RD1/context/wdio_raw.txt"

set +e
out=$(bash "$LINT" "$RD1" --outcome completed 2>&1)
rc=$?
set -e
assert_exit_code "completed + full artifacts → exit 0" "0" "$rc"

# --- 2. completed outcome but init.json missing → exit non-zero ---
echo "Test: completed outcome with missing init.json → exit non-zero"
TMP2=$(mktemp -d); _CLEANUP_DIRS+=("$TMP2")
RD2="$TMP2/run"
mkdir -p "$RD2/context"

set +e
out=$(bash "$LINT" "$RD2" --outcome completed 2>&1)
rc=$?
set -e
assert_exit_code "missing init.json → exit non-zero" "1" "$rc"
assert_contains "error mentions init.json" "init.json" "$out"

# --- 3. completed outcome but iteration history empty → exit non-zero ---
echo "Test: completed outcome with empty iteration history → exit non-zero"
TMP3=$(mktemp -d); _CLEANUP_DIRS+=("$TMP3")
RD3="$TMP3/run"
make_run_dir "$RD3" "TC-3"
jq -n '{errorType: "x", strategy: "u", targetFile: "p", locatorSnippet: "s", oldValue: "a", newValue: "b", rationale: "r", confidence: 0.5}' \
  > "$RD3/context/fix_plan.json"
echo "All specs passed" > "$RD3/context/wdio_raw.txt"

set +e
out=$(bash "$LINT" "$RD3" --outcome completed 2>&1)
rc=$?
set -e
assert_exit_code "empty history → exit non-zero" "1" "$rc"
assert_contains "error mentions iteration history" "history" "$out"

# --- 4. completed but commitSha missing → exit non-zero ---
echo "Test: completed but history[-1].commitSha missing → exit non-zero"
TMP4=$(mktemp -d); _CLEANUP_DIRS+=("$TMP4")
RD4="$TMP4/run"
make_run_dir "$RD4" "TC-4"
jq -n '{errorType: "x", strategy: "u", targetFile: "p", locatorSnippet: "s", oldValue: "a", newValue: "b", rationale: "r", confidence: 0.5}' \
  > "$RD4/context/fix_plan.json"
jq -n '{current: 1, max: 3, history: [{iteration: 0, plan: {strategy: "u"}}]}' \
  > "$RD4/context/iteration.json"
echo "All specs passed" > "$RD4/context/wdio_raw.txt"

set +e
out=$(bash "$LINT" "$RD4" --outcome completed 2>&1)
rc=$?
set -e
assert_exit_code "missing commitSha → exit non-zero" "1" "$rc"
assert_contains "error mentions commitSha" "commitSha" "$out"

# --- 5. completed but wdio_raw.txt has Failed Summary → exit non-zero ---
echo "Test: completed but wdio_raw.txt shows failures → exit non-zero"
TMP5=$(mktemp -d); _CLEANUP_DIRS+=("$TMP5")
RD5="$TMP5/run"
make_run_dir "$RD5" "TC-5"
jq -n '{errorType: "x", strategy: "u", targetFile: "p", locatorSnippet: "s", oldValue: "a", newValue: "b", rationale: "r", confidence: 0.5}' \
  > "$RD5/context/fix_plan.json"
jq -n '{current: 1, max: 3, history: [{iteration: 0, plan: {strategy: "u"}, commitSha: "abc1234"}]}' \
  > "$RD5/context/iteration.json"
cat > "$RD5/context/wdio_raw.txt" <<'EOF'
--- Failed Summary ---
TC-5 failed: element not found
EOF

set +e
out=$(bash "$LINT" "$RD5" --outcome completed 2>&1)
rc=$?
set -e
assert_exit_code "wdio still failing → exit non-zero" "1" "$rc"
assert_contains "error mentions wdio" "wdio" "$out"

# --- 6. failed outcome only requires init.json + at least one history attempt ---
echo "Test: failed outcome with attempt → exit 0"
TMP6=$(mktemp -d); _CLEANUP_DIRS+=("$TMP6")
RD6="$TMP6/run"
make_run_dir "$RD6" "TC-6"
jq -n '{current: 1, max: 3, history: [{iteration: 0, plan: {strategy: "u"}, error: "still broken"}]}' \
  > "$RD6/context/iteration.json"

set +e
out=$(bash "$LINT" "$RD6" --outcome failed 2>&1)
rc=$?
set -e
assert_exit_code "failed + attempt logged → exit 0" "0" "$rc"

# --- 7. failed outcome with no attempts at all → exit non-zero ---
echo "Test: failed outcome with zero attempts → exit non-zero"
TMP7=$(mktemp -d); _CLEANUP_DIRS+=("$TMP7")
RD7="$TMP7/run"
make_run_dir "$RD7" "TC-7"

set +e
out=$(bash "$LINT" "$RD7" --outcome failed 2>&1)
rc=$?
set -e
assert_exit_code "failed + zero attempts → exit non-zero" "1" "$rc"

# --- 8. prod_issue outcome only requires init.json (no commit needed) ---
echo "Test: prod_issue outcome → exit 0 with just init.json"
TMP8=$(mktemp -d); _CLEANUP_DIRS+=("$TMP8")
RD8="$TMP8/run"
make_run_dir "$RD8" "TC-8"

set +e
out=$(bash "$LINT" "$RD8" --outcome prod_issue 2>&1)
rc=$?
set -e
assert_exit_code "prod_issue + init.json → exit 0" "0" "$rc"

# --- 9. unknown outcome → exit non-zero ---
echo "Test: unknown outcome → exit non-zero"
TMP9=$(mktemp -d); _CLEANUP_DIRS+=("$TMP9")
RD9="$TMP9/run"
make_run_dir "$RD9" "TC-9"

set +e
out=$(bash "$LINT" "$RD9" --outcome bogus 2>&1)
rc=$?
set -e
assert_exit_code "unknown outcome → exit non-zero" "1" "$rc"

# --- 10. missing run dir entirely → exit non-zero ---
echo "Test: missing run dir → exit non-zero"
set +e
out=$(bash "$LINT" "/nonexistent/path/run" --outcome completed 2>&1)
rc=$?
set -e
assert_exit_code "missing run dir → exit non-zero" "1" "$rc"

echo ""
echo "Results: $pass passed, $fail failed"
[[ $fail -eq 0 ]] || exit 1
