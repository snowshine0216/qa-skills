#!/usr/bin/env bats
# Tests for npm script integration with bats

@test "package.json contains test:bash script" {
    cd "$BATS_TEST_DIRNAME/../.."  # Navigate to repo root
    run grep '"test:bash"' package.json
    [ "$status" -eq 0 ]
    [[ "$output" == *'"test:bash": "bats tests/bash/*.bats"'* ]]
}

@test "bats can run tests from tests/bash directory" {
    cd "$BATS_TEST_DIRNAME/../.."  # Navigate to repo root
    run bats tests/bash/setup.test.bats
    [ "$status" -eq 0 ]
    [[ "$output" == *"ok"* ]]
}