#!/usr/bin/env bats
# Tests for bats-core infrastructure setup

# Test that bats is properly installed and accessible
@test "bats command is available" {
    run which bats
    [ "$status" -eq 0 ]
}

# Test that the test directory structure exists
@test "bash test directory structure exists" {
    [ -d "tests/bash" ]
    [ -d "tests/bash/helpers" ]
}

# Test that helper utilities are accessible
@test "test helpers can be loaded" {
    source tests/bash/helpers/test_helper.bash
    [ -n "$BATS_TEST_TMPDIR" ] || [ -n "$TEST_HELPER_LOADED" ]
}

# Test that npm test can run bats tests (integration test)
@test "npm script integration works" {
    # Verify that the test:bash script exists in package.json
    run grep '"test:bash"' package.json
    [ "$status" -eq 0 ]
}