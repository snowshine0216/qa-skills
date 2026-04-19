#!/usr/bin/env bats

# Test bats-core testing infrastructure
# This file validates that the basic bats framework is working correctly

load 'helpers/test_helper'

@test "bats framework is functional" {
    run echo "bats is working"
    [ "$status" -eq 0 ]
    [ "$output" = "bats is working" ]
}

@test "test helpers directory is available" {
    [ -d "${BATS_TEST_DIRNAME}/helpers" ]
}

@test "qa-skills repo root is accessible" {
    [ -f "${QA_SKILLS_ROOT}/package.json" ]
    run grep -q '"name": "qa-skills"' "${QA_SKILLS_ROOT}/package.json"
    [ "$status" -eq 0 ]
}

@test "can access orchestrator script" {
    [ -f "${QA_SKILLS_ROOT}/orchestrator.sh" ]
    [ -x "${QA_SKILLS_ROOT}/orchestrator.sh" ]
}