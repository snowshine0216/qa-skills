#!/usr/bin/env bats
# Tests for qa-skills specific helper utilities

# Load qa-skills specific helper functions
load helpers/qa_skills_helper

@test "setup_qa_skills_mocks creates mock commands" {
    setup_test_dir "mock_test"
    setup_qa_skills_mocks

    # Test that mock commands are available
    run which gh
    [ "$status" -eq 0 ]

    run which jq
    [ "$status" -eq 0 ]

    run which curl
    [ "$status" -eq 0 ]

    cleanup_qa_skills_mocks
    cleanup_test_dir
}

@test "setup_qa_skills_run_dir creates proper directory structure" {
    setup_qa_skills_run_dir "test-skill" "TEST-456"

    [ -n "$QA_SKILLS_OUTPUT_DIR" ]
    [ -d "$QA_SKILLS_OUTPUT_DIR" ]
    [ "$ISSUE_KEY" = "TEST-456" ]
    [ "$SKILL_NAME" = "test-skill" ]

    # Check directory structure
    expected_path="${TEST_DIR}/output/test-skill/TEST-456"
    [ "$QA_SKILLS_OUTPUT_DIR" = "$expected_path" ]
    [ -d "$expected_path" ]

    cleanup_test_dir
}

@test "mock commands work as expected" {
    setup_test_dir "mock_behavior_test"
    setup_qa_skills_mocks

    # Test gh mock
    run gh version
    [ "$status" -eq 0 ]
    [[ "$stderr" == *"gh mock called"* ]]

    # Test curl mock
    run curl "http://example.com"
    [ "$status" -eq 0 ]
    [[ "$output" == *'"mock": "response"'* ]]

    cleanup_qa_skills_mocks
    cleanup_test_dir
}

@test "assert_script_exits_with works for simple scripts" {
    setup_test_dir "script_test"

    # Create a simple test script
    cat > "$TEST_DIR/test_script.sh" << 'EOF'
#!/usr/bin/env bash
echo "Hello World"
exit 0
EOF

    run assert_script_exits_with 0 "$TEST_DIR/test_script.sh"
    [ "$status" -eq 0 ]

    cleanup_test_dir
}