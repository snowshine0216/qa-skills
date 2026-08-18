#!/usr/bin/env bash
# Integration smoke test for migrate-from-tanzu.sh.
# Stubs kubectl so the test runs without real clusters and asserts:
#   1. --help works and exits 0
#   2. unknown alias errors out
#   3. --dry-run completes Phases 0..4 without invoking 'kubectl exec -i'
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/migrate-from-tanzu.sh"
REPO_ROOT="$(cd "$HERE/../../../.." && pwd)"
export QA_SKILLS_MAIN_ROOT="${QA_SKILLS_MAIN_ROOT:-$REPO_ROOT}"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

# Test 1: --help exits 0
if "$ENTRY" --help >/dev/null 2>&1; then note "PASS --help exits 0"; else note "FAIL --help"; fi

# Test 2: unknown alias errors out
if "$ENTRY" nope >/dev/null 2>&1; then note "FAIL unknown alias should error"; else note "PASS unknown alias errors out"; fi

# Test 3: --dry-run with stubbed kubectl
STUB_DIR=$(mktemp -d)
LOG_FILE="$STUB_DIR/kubectl-calls.log"
cat > "$STUB_DIR/kubectl" <<EOF
#!/usr/bin/env bash
echo "\$@" >> "$LOG_FILE"
case "\$*" in
  *"config view --minify"*)       echo "https://10.16.34.50:6443"; exit 0;;
  *"--context"*"get ns"*)         echo "namespace1"; exit 0;;
  *"get pods -o name"*)           echo "pod/mstr-env-xyd9e-iserver-0"; echo "pod/mstr-env-xyd9e-library-12345-abc"; exit 0;;
  *"exec"*"cat"*"library/config/configOverride.properties")
                                  cat "$SCRIPTS/test/fixtures/jlonq/tanzu-source/configOverride.properties"; exit 0;;
  *"exec"*"cat"*"library-wa-default"*)
                                  cat "$SCRIPTS/test/fixtures/jlonq/eks-current/configOverride.properties"; exit 0;;
  *"exec -i"*)                    echo "STUB-FORBIDDEN: exec -i should not run in --dry-run" >&2; exit 99;;
  *)                              exit 0;;
esac
EOF
chmod +x "$STUB_DIR/kubectl"

PATH="$STUB_DIR:$PATH" "$ENTRY" jlonq --dry-run --yes >/dev/null 2>"$STUB_DIR/run.err" || {
  echo "--- run.err ---"; cat "$STUB_DIR/run.err"
  note "FAIL --dry-run exited non-zero"
  exit 1
}

# Assert Phases 0..4 all recorded as pass
TSV="$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/jlonq/.stages.tsv"
for ph in 0 1 2 3 4; do
  status=$(awk -F'\t' -v p="$ph" '$1==p {print $3; exit}' "$TSV")
  if [[ "$status" == "pass" ]]; then note "PASS phase $ph recorded as pass"; else note "FAIL phase $ph status=$status"; fi
done

# Assert no `exec -i` was invoked
if grep -q "exec -i" "$LOG_FILE"; then
  echo "--- kubectl calls ---"; grep "exec -i" "$LOG_FILE"
  note "FAIL exec -i should be skipped in --dry-run"
else
  note "PASS no exec -i in --dry-run"
fi

# Assert merged file exists
if [[ -f "$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/jlonq/configOverride.properties.merged" ]]; then
  note "PASS merged file written"
else
  note "FAIL merged file missing"
fi

# Cleanup
rm -rf "$STUB_DIR"
rm -rf "$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/jlonq"

echo
echo "summary: $pass passed, $fail failed"
exit $fail
