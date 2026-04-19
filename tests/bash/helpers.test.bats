#!/usr/bin/env bats
# Tests for helper utilities in test_helper.bash

# Load helper functions
load helpers/test_helper

@test "setup_test_dir creates a test directory" {
    setup_test_dir "test_case"
    [ -n "$TEST_DIR" ]
    [ -d "$TEST_DIR" ]
    cleanup_test_dir
}

@test "assert_command_exists passes for existing commands" {
    run assert_command_exists "bash"
    [ "$status" -eq 0 ]
}

@test "assert_command_exists fails for non-existing commands" {
    run assert_command_exists "nonexistentcommand12345"
    [ "$status" -ne 0 ]
}

@test "assert_file_contains works correctly" {
    setup_test_dir "file_test"
    echo "hello world" > "$TEST_DIR/test.txt"

    run assert_file_contains "$TEST_DIR/test.txt" "hello"
    [ "$status" -eq 0 ]

    run assert_file_contains "$TEST_DIR/test.txt" "goodbye"
    [ "$status" -ne 0 ]

    cleanup_test_dir
}

@test "assert_directory_exists works correctly" {
    setup_test_dir "dir_test"
    mkdir -p "$TEST_DIR/subdir"

    run assert_directory_exists "$TEST_DIR/subdir"
    [ "$status" -eq 0 ]

    run assert_directory_exists "$TEST_DIR/nonexistent"
    [ "$status" -ne 0 ]

    cleanup_test_dir
}

@test "setup_qa_skills_env sets test environment variables" {
    setup_qa_skills_env
    [ "$QA_SKILLS_TEST_MODE" = "true" ]
    [ "$NODE_ENV" = "test" ]
    [ "$SKIP_EXTERNAL_CALLS" = "true" ]
    [ "$DRY_RUN" = "true" ]
}