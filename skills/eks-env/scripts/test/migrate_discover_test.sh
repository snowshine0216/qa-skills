#!/usr/bin/env bash
# Unit tests for migrate-discover.sh.
# Tests the alias-config resolver in isolation. EKS env-id discovery (which
# requires kubectl) is tested via stubbing.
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

# 1. Known alias resolves to expected fields
out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" config jlonq tanzu_context)
assert_eq "$out" "tkgs-cluster-b" "jlonq.tanzu_context"

out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" config pkb3f tanzu_namespace)
assert_eq "$out" "mstr-env-mci-pkb3f-dev" "pkb3f.tanzu_namespace"

# 2. Unknown alias exits non-zero with a useful message
out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" config nope tanzu_context 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 ]] && assert_eq "ok" "ok" "unknown alias exits non-zero" || assert_eq "ok" "fail" "unknown alias exits non-zero"
[[ "$out" == *"jlonq"* && "$out" == *"pkb3f"* ]] && assert_eq "ok" "ok" "unknown alias error lists valid aliases" || assert_eq "$out" "expected list" "unknown alias error lists valid aliases"

echo
echo "summary: $pass passed, $fail failed"
exit $fail
