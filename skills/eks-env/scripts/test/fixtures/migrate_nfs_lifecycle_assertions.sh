#!/usr/bin/env bash
# Lifecycle failure-path assertions shared by the NFS retention integration test.

expect_before_apply_failure() { # $1=mode $2=diagnostic
  local mode="$1" diagnostic="$2"
  run_case "$mode"
  if [[ "$RC" -ne 0 ]] && grep -q "$diagnostic" "$CASE/output.log" \
    && ! grep -q 'apply -f' "$CASE/kubectl.log"; then
    note "PASS $mode aborts before recreation"
  else
    note "FAIL $mode did not abort safely (rc=$RC)"
  fi
}

expect_after_apply_failure() { # $1=mode $2=diagnostic
  local mode="$1" diagnostic="$2"
  run_case "$mode"
  if [[ "$RC" -ne 0 ]] && grep -q "$diagnostic" "$CASE/output.log" \
    && grep -q 'apply -f' "$CASE/kubectl.log" \
    && ! grep -q 'migrate-nfs done' "$CASE/output.log"; then
    note "PASS $mode prevents false migration success"
  else
    note "FAIL $mode allowed false migration success (rc=$RC)"
  fi
}

expect_before_apply_failure retain-patch-fail 'Could not set old PV'
expect_before_apply_failure delete-cr-fail 'Could not delete MstrEnvironment'
expect_before_apply_failure cr-still-present 'MstrEnvironment still exists after delete'
expect_before_apply_failure delete-pvc-fail 'Could not delete PVC'
expect_before_apply_failure pvc-still-present 'PVC still exists after delete'
expect_after_apply_failure replacement-pvc-missing 'Replacement PVC did not appear'
expect_after_apply_failure replacement-wrong-sc 'expected storage class'
expect_before_apply_failure concurrent-lock 'Another migration is active'
expect_before_apply_failure source-cr-drift 'Source CR spec changed after capture'
expect_before_apply_failure source-config-drift 'Library configOverride.properties changed after capture'
expect_before_apply_failure source-plugin-drift 'plugins changed after capture'
