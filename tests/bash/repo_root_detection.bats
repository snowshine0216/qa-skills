#!/usr/bin/env bats

# Test repository root detection robustness
# These tests validate that QA_SKILLS_ROOT detection works in various scenarios

load 'helpers/test_helper'

@test "QA_SKILLS_ROOT is set and valid" {
    [ -n "$QA_SKILLS_ROOT" ]
    [ -d "$QA_SKILLS_ROOT" ]
}

@test "QA_SKILLS_ROOT points to qa-skills repository" {
    [ -f "$QA_SKILLS_ROOT/package.json" ]
    run grep -q '"name": "qa-skills"' "$QA_SKILLS_ROOT/package.json"
    assert_success
}

@test "QA_SKILLS_ROOT contains expected directories" {
    assert_directory_exists "$QA_SKILLS_ROOT/tests"
    assert_directory_exists "$QA_SKILLS_ROOT/tests/bash"
    assert_directory_exists "$QA_SKILLS_ROOT/tests/bash/helpers"
}

@test "QA_SKILLS_ROOT is absolute path" {
    [[ "$QA_SKILLS_ROOT" == /* ]]
}

@test "repository root detection is consistent" {
    # Test that the QA_SKILLS_ROOT we got is valid
    [ -n "$QA_SKILLS_ROOT" ]
    [ -d "$QA_SKILLS_ROOT" ]
    [ -f "$QA_SKILLS_ROOT/package.json" ]
}

@test "can run git commands in repository root" {
    run_in_qa_skills_root "git rev-parse --is-inside-work-tree"
    assert_success
    [ "$output" = "true" ]
}

@test "package.json contains required bats configuration" {
    run grep '"test:bash"' "$QA_SKILLS_ROOT/package.json"
    assert_success
    assert_output_contains "bats"

    run grep '"bats"' "$QA_SKILLS_ROOT/package.json"
    assert_success
}