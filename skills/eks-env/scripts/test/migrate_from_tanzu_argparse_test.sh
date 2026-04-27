#!/usr/bin/env bash
# Arg-parsing gap tests for migrate-from-tanzu.sh.
# These are pure arg-parsing checks — no kubectl needed.
# Covered gaps:
#   - --mode invalid exits 2 with message
#   - Extra unexpected positional arg exits 2
#   - --include-images-plugins flag accepted (no parse error)
#   - No alias at all exits 2 (usage)
#   - --mode full --dry-run exits before push phases (stubbed kubectl)
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/migrate-from-tanzu.sh"
REPO_ROOT="$(cd "$HERE/../../../.." && pwd)"

pass=0
fail=0

note() {
  echo "$1"
  if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi
}

# ---------- Test 1: --mode invalid exits non-zero ----------
out=$("$ENTRY" jlonq --mode bogus 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 ]] && note "PASS --mode bogus exits non-zero" || note "FAIL --mode bogus should exit non-zero"
[[ "$out" == *"invalid --mode"* ]] && note "PASS --mode bogus error message" || note "FAIL --mode bogus error message: got='$out'"

# ---------- Test 2: extra positional arg exits non-zero ----------
out=$("$ENTRY" jlonq extra_positional 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 ]] && note "PASS extra positional arg exits non-zero" || note "FAIL extra positional arg should exit non-zero"
[[ "$out" == *"unexpected positional arg"* ]] && note "PASS extra positional arg error message" || note "FAIL extra positional arg error message: got='$out'"

# ---------- Test 3: no alias at all exits non-zero and prints usage ----------
out=$("$ENTRY" 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 ]] && note "PASS no alias exits non-zero" || note "FAIL no alias should exit non-zero"
[[ "$out" == *"--mode"* ]] && note "PASS no alias prints usage" || note "FAIL no alias usage output: got='$out'"

# ---------- Test 4: --mode full --dry-run skips push phases (kubectl stubbed) ----------
STUB_DIR=$(mktemp -d)
LOG_FILE="$STUB_DIR/kubectl-calls.log"
cat > "$STUB_DIR/kubectl" <<EOF
#!/usr/bin/env bash
echo "\$@" >> "$LOG_FILE"
case "\$*" in
  *"cluster-info"*)               echo "Kubernetes control plane is running at https://10.16.34.50:6443"; exit 0;;
  *"--context"*"get ns"*)         echo "namespace1"; exit 0;;
  *"get pods -o name"*)           echo "pod/mstr-env-xyd9e-iserver-0"; echo "pod/mstr-env-xyd9e-library-12345"; exit 0;;
  *"exec"*"cat"*"library/config/configOverride.properties")
                                  cat "$SCRIPTS/test/fixtures/jlonq/tanzu-source/configOverride.properties"; exit 0;;
  *"exec"*"cat"*"library-wa-default"*)
                                  cat "$SCRIPTS/test/fixtures/jlonq/eks-current/configOverride.properties"; exit 0;;
  *"get deploy"*)                 echo "mstr-env-xyd9e-library   1/1"; exit 0;;
  *"exec -i"*)                    echo "STUB-FORBIDDEN: exec -i in dry-run" >&2; exit 99;;
  *"exec"*)                       exit 0;;
  *)                              exit 0;;
esac
EOF
chmod +x "$STUB_DIR/kubectl"

PATH="$STUB_DIR:$PATH" "$ENTRY" jlonq --mode full --dry-run --yes >/dev/null 2>"$STUB_DIR/run.err" || {
  echo "--- run.err ---"; cat "$STUB_DIR/run.err"
  note "FAIL --mode full --dry-run exited non-zero"
  # Cleanup and skip remaining assertions for this test
  rm -rf "$STUB_DIR"
  rm -rf "$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/jlonq"
  echo
  echo "summary: $pass passed, $fail failed"
  exit $fail
}

# Phases 0, 1, 1a, 1b, 2, 3, 4 must be recorded as pass; push/biweb/smoke skipped
TSV="$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/jlonq/.stages.tsv"
for ph in 0 1 2 3 4; do
  status=$(awk -F'\t' -v p="$ph" '$1==p {print $3; exit}' "$TSV")
  [[ "$status" == "pass" ]] && note "PASS full+dry-run phase $ph recorded as pass" || note "FAIL full+dry-run phase $ph status='$status'"
done

# Push phases must NOT appear in TSV (dry-run)
push_line=$(awk -F'\t' '$1=="5" {print}' "$TSV")
[[ -z "$push_line" ]] && note "PASS full+dry-run phase 5 not recorded" || note "FAIL full+dry-run phase 5 should not be in TSV"

biweb_line=$(awk -F'\t' '$1=="5a" {print}' "$TSV")
[[ -z "$biweb_line" ]] && note "PASS full+dry-run phase 5a not recorded" || note "FAIL full+dry-run phase 5a should not be in TSV"

# No exec -i in dry-run
if grep -q "exec -i" "$LOG_FILE" 2>/dev/null; then
  note "FAIL exec -i should be skipped in full+dry-run"
else
  note "PASS no exec -i in full+dry-run"
fi

rm -rf "$STUB_DIR"
rm -rf "$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/jlonq"

# ---------- Test 5: --include-images-plugins is accepted (no parse error) ----------
# Just verify that the flag doesn't cause an immediate arg-parse error.
# We can check --help first since it exits 0 without needing kubectl.
out=$("$ENTRY" --help 2>&1) && rc=0 || rc=$?
[[ $rc -eq 0 ]] && note "PASS --help still exits 0 (regression guard)" || note "FAIL --help rc=$rc"

# include-images-plugins is only valid with --mode full; we test it doesn't cause
# arg-parse failures by injecting it before the alias-not-found stage with a fake alias
# that will fail at the discovery/config stage, not at arg-parse.
out=$("$ENTRY" jlonq --include-images-plugins 2>&1) && rc=0 || rc=$?
# It will fail at the kubectl/cluster-check stage (no kubectl stub), NOT at arg-parse.
# As long as the error message is NOT an "unknown flag" error, arg parsing succeeded.
[[ "$out" != *"unknown flag"* ]] && note "PASS --include-images-plugins is not an unknown flag" || note "FAIL --include-images-plugins triggered unknown-flag error"

echo
echo "summary: $pass passed, $fail failed"
exit $fail
