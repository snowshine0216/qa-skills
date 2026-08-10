#!/usr/bin/env bash
# Regression test: a real (non-dry-run) NFS migration must retain custom plugins
# and a captured ODBC DSN. All cluster and network effects are stubbed.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/migrate-nfs.sh"

pass=0
fail=0
note() { echo "$1"; [[ "$1" == PASS* ]] && pass=$((pass + 1)) || fail=$((fail + 1)); }

ALIAS="pq2sm"
NS="env-h3j8i7mvvjo85j7g"
CR="mci-pq2sm-dev"
TO_SC="nfs-client-provisioner-storage-class-105"
ROOT="$HERE/.migrate-nfs-retention-test-$$"
trap 'rm -rf "$ROOT"' EXIT
mkdir -p "$ROOT"

write_stubs() { # $1=case directory
  local case_dir="$1"
  mkdir -p "$case_dir/bin" "$case_dir/state" "$case_dir/eks"
  : > "$case_dir/eks/$NS.kubeconfig"
  cp "$HERE/fixtures/migrate_nfs_retention_kubectl" "$case_dir/bin/kubectl"
  cp "$HERE/fixtures/migrate_nfs_retention_helpers.sh" "$case_dir/bin/migrate_nfs_retention_helpers.sh"
  cp "$HERE/fixtures/migrate_nfs_plugins_aws" "$case_dir/bin/aws"
  cp "$HERE/fixtures/migrate_nfs_plugins_curl" "$case_dir/bin/curl"
}

source "$HERE/fixtures/migrate_nfs_retention_run_case.sh"

run_case success
if [[ "$RC" -eq 0 ]]; then
  note "PASS successful non-dry-run migration exits 0"
else
  note "FAIL success run exits $RC"
  tail -20 "$CASE/output.log"
fi
if grep -q 'delete mstrenvironment' "$CASE/kubectl.log"; then
  note "PASS success case exercised the destructive migration path"
else
  note "FAIL success case did not reach destructive migration path"
fi
for tier in library biweb mobile; do
  expected="BiwebCustom"; [[ "$tier" == "library" ]] && expected="LibraryCustom"
  [[ "$tier" == "mobile" ]] && expected="MobileCustom"
  if [[ -f "$CASE/state/restored-$tier/plugins/$expected/marker" ]]; then
    note "PASS $tier plugin archive restored to the matching running pod"
  else
    note "FAIL $tier plugin archive was not restored"
  fi
done
for plugin in library web mobile; do
  if [[ -f "$CASE/state/restored-canonical/plugins/$plugin/marker" ]]; then
    note "PASS canonical PVC plugin '$plugin' restored from /data/plugins"
  else
    note "FAIL canonical PVC plugin '$plugin' was not restored"
  fi
done
if [[ -f "$CASE/state/new-odbc.ini" ]] \
  && cmp -s "$CASE/state/new-odbc.ini" <(printf '[warehouse]\nDriver=MySQL\nServer=source\n'); then
  note "PASS captured ODBC DSN written byte-for-byte to the new ODBCINI path"
else
  note "FAIL captured ODBC DSN was not written byte-for-byte"
fi
if grep -q 'odbcinst.ini' "$CASE/kubectl.log"; then
  note "PASS restore-mysql-odbc.sh invoked after DSN restoration"
else
  note "FAIL restore-mysql-odbc.sh was not invoked"
fi
if [[ -f "$CASE/state/new-configOverride.properties" ]] \
  && cmp -s "$CASE/state/new-configOverride.properties" <(printf 'iserver.default.hostname=source\nfeature.flag=true\nidentityToken.secretKey=fresh\ntarget.only=keep\n') \
  && grep -q 'rollout restart deployment/mstr-env-test-library' "$CASE/kubectl.log"; then
  note "PASS Library configOverride is delta-merged without replacing target runtime/default settings"
else
  note "FAIL Library configOverride was not delta-merged correctly"
fi
if [[ -f "$CASE/state/mobile-target/mobile/mobileConfig-fresh.xml" ]] \
  && [[ -f "$CASE/state/mobile-target/mobile/mobileConfig-legacy.xml" ]] \
  && grep -q 'cid="fresh"' "$CASE/state/mobile-target/mobile/mobileConfig.xml" \
  && grep -q 'cid="legacy"' "$CASE/state/mobile-target/mobile/mobileConfig.xml" \
  && grep -q 'rollout restart deployment/mstr-env-test-mobile' "$CASE/kubectl.log"; then
  note "PASS Mobile config delta preserves target state and adds missing legacy config"
else
  note "FAIL Mobile config delta did not preserve and restore state"
fi

run_case runtime-secret-change
if [[ "$RC" -eq 0 ]]; then
  note "PASS runtime-managed identityToken.secretKey drift is accepted after rollout"
else
  note "FAIL runtime-managed identityToken.secretKey drift failed (rc=$RC)"
fi

run_case custom-config-drift
if [[ "$RC" -ne 0 ]] && grep -q 'configOverride.properties changed after final plugin rollout' "$CASE/output.log"; then
  note "PASS non-runtime configOverride drift after the final rollout fails"
else
  note "FAIL non-runtime configOverride key drift was accepted (rc=$RC)"
fi

run_case library-config-race
if [[ "$RC" -ne 0 ]] && grep -q 'Library config changed during delta merge' "$CASE/output.log"; then
  note "PASS concurrent Library config change fails instead of being overwritten"
else
  note "FAIL concurrent Library config change was overwritten (rc=$RC)"
fi

run_case mobile-config-final-drift
if [[ "$RC" -ne 0 ]] && grep -q 'Mobile config changed after final plugin rollout' "$CASE/output.log"; then
  note "PASS Mobile config is reverified after the final rollout"
else
  note "FAIL Mobile config drift after final rollout was accepted (rc=$RC)"
fi

run_case controller-not-running
if [[ "$RC" -ne 0 ]] && grep -q 'controllerState/environmentStatus is not RUNNING/RUNNING' "$CASE/output.log"; then
  note "PASS controllerState must be RUNNING alongside environmentStatus"
else
  note "FAIL non-RUNNING controllerState was accepted (rc=$RC)"
fi

run_case missing-required-secret
if [[ "$RC" -ne 0 ]] && ! grep -q 'delete mstrenvironment' "$CASE/kubectl.log" \
  && grep -qx 'rendered-secret' "$CASE/eks/$NS-nfs-migrate/secret-names.required"; then
  note "PASS missing rendered Secret fails closed before deletion with a persisted name inventory"
else
  note "FAIL missing rendered Secret did not stop before deletion (rc=$RC)"
fi
if ! grep -qE 'MIGRATE_DNS_UPDATER|dig \+short|DNS verified' "$ENTRY"; then
  note "PASS changed LB IP is not a DNS mutation or migration failure gate"
else
  note "FAIL migration still enforces DNS updating or verification"
fi

run_case capture-fail
if [[ "$RC" -ne 0 ]] && ! grep -q 'delete mstrenvironment' "$CASE/kubectl.log"; then
  note "PASS failed plugin archive capture aborts before destructive deletion"
else
  note "FAIL failed plugin archive capture did not fail closed (rc=$RC)"
fi

run_case missing-biweb
if [[ "$RC" -ne 0 ]] && ! grep -q 'delete mstrenvironment' "$CASE/kubectl.log"; then
  note "PASS missing BI Web pod fails closed before deletion"
else
  note "FAIL missing BI Web pod was allowed to migrate (rc=$RC)"
fi

run_case plugin-verify-fail
if [[ "$RC" -ne 0 ]] && grep -q 'delete mstrenvironment' "$CASE/kubectl.log"; then
  note "PASS missing restored plugin directory fails the migration after RUNNING"
else
  note "FAIL missing restored plugin directory was not fail-closed (rc=$RC)"
fi

run_case nested-plugin-mismatch
if [[ "$RC" -ne 0 ]] && grep -q 'Plugin manifest differs after restore' "$CASE/output.log"; then
  note "PASS altered and stale nested plugin files fail exact manifest verification"
else
  note "FAIL nested plugin manifest mismatch was accepted (rc=$RC)"
fi

run_case odbc-verify-fail
if [[ "$RC" -ne 0 ]] && grep -q 'cat /opt/mstr/ContainerState/iServer/new-odbc.ini' "$CASE/kubectl.log"; then
  note "PASS ODBC byte-verification mismatch fails the migration"
else
  note "FAIL ODBC byte-verification mismatch was not fail-closed (rc=$RC)"
fi

run_case no-mysql-driver
if [[ "$RC" -eq 0 ]] && [[ -f "$CASE/state/new-odbc.ini" ]] \
  && ! grep -q 'odbcinst.ini' "$CASE/kubectl.log"; then
  note "PASS ODBC DSN is retained without invoking MySQL restore when driver is absent"
else
  note "FAIL absent MySQL driver prevented DSN retention or still invoked restore (rc=$RC)"
fi

run_case driver-check-error
if [[ "$RC" -ne 0 ]] && grep -q 'Could not determine whether the PVC-backed MySQL ODBC driver exists' "$CASE/output.log"; then
  note "PASS MySQL driver inspection errors fail closed"
else
  note "FAIL MySQL driver inspection error was treated as driver absence (rc=$RC)"
fi

run_case no-wait
if [[ "$RC" -ne 0 ]] && ! grep -q 'delete mstrenvironment' "$CASE/kubectl.log"; then
  note "PASS --no-wait refuses a migration whose retained state needs verification"
else
  note "FAIL --no-wait could falsely report retention complete (rc=$RC)"
fi

source "$HERE/fixtures/migrate_nfs_lifecycle_assertions.sh"

echo
echo "summary: $pass passed, $fail failed"
exit "$fail"
