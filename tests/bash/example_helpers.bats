#!/usr/bin/env bats

# Example test demonstrating the use of helpers
# This shows how to write effective bash tests using the shared utilities

load 'helpers/test_helper'

@test "helper functions work correctly" {
    # Test temporary directory setup
    [ -d "$TEST_TEMP_DIR" ]
    [ "$PWD" = "$TEST_TEMP_DIR" ]

    # Test file creation and assertion
    echo "test content" > test_file.txt
    assert_file_exists "test_file.txt"

    # Test directory creation and assertion
    mkdir test_dir
    assert_directory_exists "test_dir"
}

@test "can run commands in qa-skills root" {
    run_in_qa_skills_root "ls package.json"
    assert_success

    run_in_qa_skills_root "test -f package.json"
    assert_success
}

@test "output assertion helpers work" {
    run echo "hello world"
    assert_success
    assert_output_contains "hello"
    assert_output_contains "world"

    run false
    assert_failure
}

@test "can access repository files via QA_SKILLS_ROOT" {
    assert_file_exists "${QA_SKILLS_ROOT}/package.json"
    assert_directory_exists "${QA_SKILLS_ROOT}/tests"

    run grep -q '"name": "qa-skills"' "${QA_SKILLS_ROOT}/package.json"
    assert_success
}