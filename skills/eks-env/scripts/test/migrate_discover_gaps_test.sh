#!/usr/bin/env bash
# Gap tests for migrate-discover.sh — covers commands and error paths missed
# by migrate_discover_test.sh:
#   - tanzu_iserver_pod command
#   - tanzu_iserver_container command
#   - eks_iserver_container command (via stub)
#   - list_aliases command
#   - unknown command exits non-zero with message
#   - known alias but missing field exits non-zero
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
LIB="$SCRIPTS/lib/migrate-discover.sh"
CONFIG="$SCRIPTS/migration-config.json"

pass=0
fail=0

assert_eq() {
  local got="$1" want="$2" name="$3"
  if [[ "$got" == "$want" ]]; then
    echo "PASS $name"
    pass=$((pass+1))
  else
    echo "FAIL $name: got='$got' want='$want'"
    fail=$((fail+1))
  fi
}

assert_rc_nonzero() {
  local rc="$1" name="$2"
  if [[ "$rc" -ne 0 ]]; then
    echo "PASS $name"
    pass=$((pass+1))
  else
    echo "FAIL $name: expected non-zero exit, got 0"
    fail=$((fail+1))
  fi
}

assert_contains() {
  local haystack="$1" needle="$2" name="$3"
  if [[ "$haystack" == *"$needle"* ]]; then
    echo "PASS $name"
    pass=$((pass+1))
  else
    echo "FAIL $name: '$needle' not in output"
    fail=$((fail+1))
  fi
}

# ---------- tanzu_iserver_pod ----------
out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" tanzu_iserver_pod jlonq)
assert_eq "$out" "mci-jlonq-dev-iserver-0" "tanzu_iserver_pod jlonq"

out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" tanzu_iserver_pod pkb3f)
assert_eq "$out" "mci-pkb3f-dev-iserver-0" "tanzu_iserver_pod pkb3f"

# ---------- tanzu_iserver_container ----------
out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" tanzu_iserver_container jlonq)
assert_eq "$out" "mci-jlonq-dev-iserver" "tanzu_iserver_container jlonq"

out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" tanzu_iserver_container pkb3f)
assert_eq "$out" "mci-pkb3f-dev-iserver" "tanzu_iserver_container pkb3f"

# ---------- eks_iserver_container (needs kubectl stub) ----------
STUB_DIR=$(mktemp -d)
cat > "$STUB_DIR/kubectl" <<'EOF'
#!/usr/bin/env bash
# Stub: return a fake iserver-0 pod for eks_iserver_container
echo "pod/mstr-env-wi3u4-iserver-0"
exit 0
EOF
chmod +x "$STUB_DIR/kubectl"
out=$(PATH="$STUB_DIR:$PATH" MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" eks_iserver_container pkb3f)
assert_eq "$out" "mstr-env-wi3u4-iserver" "eks_iserver_container pkb3f via stub"
rm -rf "$STUB_DIR"

# ---------- list_aliases ----------
out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" list_aliases)
assert_contains "$out" "jlonq" "list_aliases includes jlonq"
assert_contains "$out" "pkb3f" "list_aliases includes pkb3f"

# ---------- unknown command exits non-zero with error message ----------
out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" not_a_real_command 2>&1) && rc=0 || rc=$?
assert_rc_nonzero "$rc" "unknown command exits non-zero"
assert_contains "$out" "unknown command" "unknown command error message"

# ---------- known alias but missing field exits non-zero ----------
# Use a temp config where 'jlonq' exists but 'dns' field is absent
TEMP_CONFIG=$(mktemp)
cat > "$TEMP_CONFIG" <<'EOF'
{
  "jlonq": {
    "tanzu_context": "tkgs-cluster-b",
    "tanzu_namespace": "mstr-env-mci-jlonq-dev",
    "eks_kubeconfig": "/tmp/fake.kubeconfig",
    "eks_namespace": "env-o0glv9rywnajqv7i"
  }
}
EOF
out=$(MIGRATE_CONFIG_PATH="$TEMP_CONFIG" bash "$LIB" config jlonq dns 2>&1) && rc=0 || rc=$?
assert_rc_nonzero "$rc" "missing field exits non-zero"
assert_contains "$out" "no field" "missing field error mentions 'no field'"
rm -f "$TEMP_CONFIG"

# ---------- config resolves dns and eks_namespace fields ----------
out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" config jlonq dns)
assert_eq "$out" "mci-jlonq-dev.hypernow.microstrategy.com" "jlonq.dns resolved"

out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" config pkb3f eks_namespace)
assert_eq "$out" "env-8s08da361qq2jqje" "pkb3f.eks_namespace resolved"

echo
echo "summary: $pass passed, $fail failed"
exit $fail
