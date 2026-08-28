#!/usr/bin/env bats

load 'helpers/test_helper'

@test "set-strategy-license public CLI contract" {
  run bash "$QA_SKILLS_ROOT/skills/eks-env/scripts/test/set_strategy_license_test.sh"
  assert_success
  [[ "$output" == *'PASS verify-only verifies read-only'* ]]
  [[ "$output" == *'PASS rollback has resource version and verifies restored spec'* ]]
}
