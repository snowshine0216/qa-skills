#!/usr/bin/env bash
# Unit tests for collect_materials.sh
# Usage: bash skills/daily-update/scripts/test/collect_materials.test.sh
set -euo pipefail

PASS=0
FAIL=0

assert_eq() {
  local label="$1" expected="$2" actual="$3"
  if [[ "${expected}" == "${actual}" ]]; then
    printf '  PASS: %s\n' "${label}"
    PASS=$((PASS + 1))
  else
    printf '  FAIL: %s\n    expected: %s\n    actual:   %s\n' "${label}" "${expected}" "${actual}" >&2
    FAIL=$((FAIL + 1))
  fi
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COLLECT="${SCRIPT_DIR}/../lib/collect_materials.sh"

setup_run_stub() {
  REPO_ROOT_STUB="$(mktemp -d)"
  mkdir -p "${REPO_ROOT_STUB}/output/daily-update/2026-04-10/context/user_materials"
  export RUNS_ROOT="${REPO_ROOT_STUB}/output/daily-update"
}

cleanup_stub() {
  rm -rf "${REPO_ROOT_STUB:-}"
  unset RUNS_ROOT
}

# ---- Test 1: missing path exits silently (no error output, exit 0) ----
printf '\nTest: missing materials path exits silently\n'
setup_run_stub
stderr_out=$(bash "${COLLECT}" "2026-04-10" "/nonexistent/path/xyz" 2>&1)
exit_code=$?
assert_eq "exit 0 on missing path" "0" "${exit_code}"
assert_eq "no output on missing path" "" "${stderr_out}"
cleanup_stub

# ---- Test 2: empty directory exits silently (no output, exit 0) ----
printf '\nTest: empty materials directory exits silently\n'
setup_run_stub
EMPTY_DIR="$(mktemp -d)"
stderr_out=$(bash "${COLLECT}" "2026-04-10" "${EMPTY_DIR}" 2>&1)
exit_code=$?
assert_eq "exit 0 on empty dir" "0" "${exit_code}"
assert_eq "no output on empty dir" "" "${stderr_out}"
rmdir "${EMPTY_DIR}"
cleanup_stub

# ---- Test 3: directory with files is copied and indexed ----
printf '\nTest: directory with files is copied and indexed\n'
setup_run_stub
SRC="$(mktemp -d)"
echo "hello" > "${SRC}/notes.txt"
echo "world" > "${SRC}/more.txt"

bash "${COLLECT}" "2026-04-10" "${SRC}"

DEST="${RUNS_ROOT}/2026-04-10/context/user_materials"
INDEX="${RUNS_ROOT}/2026-04-10/context/user_materials_index.txt"

assert_eq "notes.txt copied" "true" "$([[ -f "${DEST}/notes.txt" ]] && echo true || echo false)"
assert_eq "more.txt copied"  "true" "$([[ -f "${DEST}/more.txt"  ]] && echo true || echo false)"
assert_eq "index exists"     "true" "$([[ -f "${INDEX}" ]] && echo true || echo false)"
count=$(grep -c '^-' "${INDEX}")
assert_eq "index has 2 entries" "2" "${count}"
rm -rf "${SRC}"
cleanup_stub

# ---- Test 4: single file path (not directory) is copied and indexed ----
printf '\nTest: single file path is copied and indexed\n'
setup_run_stub
SINGLE="$(mktemp)"
echo "singlefile" > "${SINGLE}"

bash "${COLLECT}" "2026-04-10" "${SINGLE}"

DEST="${RUNS_ROOT}/2026-04-10/context/user_materials"
INDEX="${RUNS_ROOT}/2026-04-10/context/user_materials_index.txt"

assert_eq "single file copied" "true" "$([[ -f "${DEST}/$(basename "${SINGLE}")" ]] && echo true || echo false)"
assert_eq "index has 1 entry"  "1"    "$(grep -c '^-' "${INDEX}")"
rm -f "${SINGLE}"
cleanup_stub

# ---- Summary ----
printf '\n%d passed, %d failed\n' "${PASS}" "${FAIL}"
[[ "${FAIL}" -eq 0 ]]
