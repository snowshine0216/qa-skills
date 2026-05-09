#!/usr/bin/env bash
# Bash unit test for the pause-marker check in lint_run_dir.sh.
set -euo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/../lint_run_dir.sh"
TMP="$(mktemp -d)"
trap "rm -rf '$TMP'" EXIT

mkdir -p "$TMP/run/context"
mkdir -p "$TMP/spec_repo/tests/wdio/specs"

# Minimal init.json + iteration.json + fix_plan.json + wdio_raw.txt for `completed`.
cat > "$TMP/run/context/init.json" <<JSON
{
  "tcId": "TC00000",
  "specFile": "ReportEditor_test.spec.js",
  "specRepo": "$TMP/spec_repo",
  "branch": "fix/test"
}
JSON
cat > "$TMP/run/context/iteration.json" <<JSON
{ "history": [{ "commitSha": "abc123" }] }
JSON
cat > "$TMP/run/context/fix_plan.json" <<JSON
{ "errorType": "value_drift" }
JSON
cat > "$TMP/run/context/wdio_raw.txt" <<TXT
TC00000: passed.
TXT

# Failure case: spec file STILL has a pause marker.
cat > "$TMP/spec_repo/tests/wdio/specs/ReportEditor_test.spec.js" <<JS
describe('x', () => {
  it('y', async () => {
    // [fsf-pause-begin]
    await new Promise((r) => setTimeout(r, 3600000));
    // [fsf-pause-end]
    expect(1).toBe(1);
  });
});
JS

if bash "$SCRIPT" "$TMP/run" --outcome completed 2>/dev/null; then
  echo "FAIL: expected exit 1 when pause marker present, got exit 0"; exit 1
fi
echo "PASS: rejects completed when pause marker present"

# Success case: spec file is clean.
cat > "$TMP/spec_repo/tests/wdio/specs/ReportEditor_test.spec.js" <<JS
describe('x', () => {
  it('y', async () => {
    expect(1).toBe(1);
  });
});
JS

bash "$SCRIPT" "$TMP/run" --outcome completed
echo "PASS: accepts completed when spec is clean"
echo "All tests passed."
