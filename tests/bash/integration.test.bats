#!/usr/bin/env bats
# Integration test to verify the complete bash testing setup

load helpers/qa_skills_helper

@test "complete integration test - bash testing infrastructure works end-to-end" {
    # Test basic setup
    setup_qa_skills_run_dir "integration-test" "INT-001"
    setup_qa_skills_mocks

    # Verify environment is set up correctly
    [ "$QA_SKILLS_TEST_MODE" = "true" ]
    [ "$ISSUE_KEY" = "INT-001" ]
    [ "$SKILL_NAME" = "integration-test" ]
    [ -d "$OUTPUT_DIR" ]

    # Test that we can create and test a simple bash script
    cat > "$TEST_DIR/simple_script.sh" << 'EOF'
#!/usr/bin/env bash
set -euo pipefail
echo "Script running with ISSUE_KEY: ${ISSUE_KEY}"
echo "Output dir: ${OUTPUT_DIR}"
echo "Test completed successfully"
exit 0
EOF

    # Test the script
    run bash "$TEST_DIR/simple_script.sh"
    [ "$status" -eq 0 ]
    [[ "$output" == *"ISSUE_KEY: INT-001"* ]]
    [[ "$output" == *"Test completed successfully"* ]]

    # Test external command mocking
    run gh --version
    [ "$status" -eq 0 ]

    # Clean up
    cleanup_qa_skills_mocks
    cleanup_test_dir

    # If we get here, the integration test passed
    echo "Bash testing infrastructure is fully functional!"
}