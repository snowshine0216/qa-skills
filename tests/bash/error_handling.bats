#!/usr/bin/env bats

# Test error handling and robustness of the helpers
# These tests validate that the helpers handle error conditions gracefully

load 'helpers/test_helper'

@test "temp directory is created and accessible" {
    [ -n "$TEST_TEMP_DIR" ]
    [ -d "$TEST_TEMP_DIR" ]
    [ -w "$TEST_TEMP_DIR" ]

    # Should be in a standard temp location
    case "$TEST_TEMP_DIR" in
        /tmp/* | /var/folders/* | "$TMPDIR"*)
            ;;  # OK
        *)
            fail "TEST_TEMP_DIR not in expected temp location: $TEST_TEMP_DIR"
            ;;
    esac
}

@test "assertion helpers provide clear error messages" {
    # Test assert_file_exists with non-existent file
    run assert_file_exists "nonexistent_file"
    [ "$status" -eq 1 ]

    # Test assert_directory_exists with non-existent directory
    run assert_directory_exists "nonexistent_dir"
    [ "$status" -eq 1 ]
}

@test "assert_success and assert_failure work correctly" {
    # Test successful command
    run true
    assert_success

    # Test failing command
    run false
    assert_failure
}

@test "assert_output_contains works correctly" {
    run echo "hello world test"
    assert_output_contains "hello"
    assert_output_contains "world"
    assert_output_contains "hello world"

    # Test failure case — call helper directly (not via `run`) so it evaluates
    # against the previous run's $output. `run assert_output_contains ...` would
    # execute in a subshell where $output isn't the captured parent value.
    run bash -c "echo 'hello world'; exit 0"
    ! assert_output_contains "nonexistent"
}

@test "run_in_qa_skills_root preserves exit codes" {
    run_in_qa_skills_root "true"
    assert_success

    run_in_qa_skills_root "false"
    assert_failure
}

@test "working directory isolation works" {
    # Should start in temp directory
    [ "$PWD" = "$TEST_TEMP_DIR" ]

    # Create a test file
    echo "test" > test_isolation.txt
    [ -f "test_isolation.txt" ]

    # This file should not exist in the original directory
    [ ! -f "$ORIGINAL_PWD/test_isolation.txt" ]
}