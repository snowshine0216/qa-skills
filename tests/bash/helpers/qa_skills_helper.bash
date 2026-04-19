#!/usr/bin/env bash
# Specialized utilities for testing bash scripts in qa-skills

# Source the main test helper
source "$(dirname "${BASH_SOURCE[0]}")/test_helper.bash"

# Common patterns for testing qa-skills bash scripts

# Mock external commands that qa-skills scripts typically use
setup_qa_skills_mocks() {
    # Create mock directory for external commands
    MOCK_BIN_DIR="${TEST_DIR}/mock-bin"
    mkdir -p "${MOCK_BIN_DIR}"
    export PATH="${MOCK_BIN_DIR}:${PATH}"

    # Mock common external commands
    cat > "${MOCK_BIN_DIR}/gh" << 'EOF'
#!/usr/bin/env bash
echo "gh mock called with args: $*" >&2
exit 0
EOF
    chmod +x "${MOCK_BIN_DIR}/gh"

    cat > "${MOCK_BIN_DIR}/jq" << 'EOF'
#!/usr/bin/env bash
# Simple jq mock - just pass through for basic cases
cat
EOF
    chmod +x "${MOCK_BIN_DIR}/jq"

    cat > "${MOCK_BIN_DIR}/curl" << 'EOF'
#!/usr/bin/env bash
echo "curl mock called with args: $*" >&2
echo '{"mock": "response"}'
exit 0
EOF
    chmod +x "${MOCK_BIN_DIR}/curl"
}

# Teardown mocks
cleanup_qa_skills_mocks() {
    if [[ -n "${MOCK_BIN_DIR:-}" ]] && [[ -d "${MOCK_BIN_DIR}" ]]; then
        # Remove mock bin from PATH
        PATH="${PATH//${MOCK_BIN_DIR}:/}"
        PATH="${PATH//:${MOCK_BIN_DIR}/}"
        PATH="${PATH/${MOCK_BIN_DIR}}"
        rm -rf "${MOCK_BIN_DIR}"
    fi
}

# Set up a test run directory with the qa-skills pattern
setup_qa_skills_run_dir() {
    local skill_name="$1"
    local issue_key="${2:-TEST-123}"

    setup_test_dir "qa_skills_test"
    setup_qa_skills_env  # Ensure env is set up

    # Create output directory structure like qa-skills uses
    QA_SKILLS_OUTPUT_DIR="${TEST_DIR}/output/${skill_name}/${issue_key}"
    mkdir -p "${QA_SKILLS_OUTPUT_DIR}"
    export QA_SKILLS_OUTPUT_DIR

    # Set common qa-skills environment variables
    export ISSUE_KEY="${issue_key}"
    export SKILL_NAME="${skill_name}"
    export OUTPUT_DIR="${QA_SKILLS_OUTPUT_DIR}"
}

# Assert that a bash script exits with expected code
assert_script_exits_with() {
    local expected_exit_code="$1"
    local script_path="$2"
    shift 2  # Remove first two arguments
    local script_args="$*"

    run bash "${script_path}" ${script_args}
    if [[ "$status" -ne "$expected_exit_code" ]]; then
        echo "Script ${script_path} exited with $status, expected ${expected_exit_code}" >&2
        echo "Output: $output" >&2
        return 1
    fi
}

# Assert that a script produces expected output
assert_script_output_contains() {
    local expected_content="$1"
    local script_path="$2"
    shift 2
    local script_args="$*"

    run bash "${script_path}" ${script_args}
    if ! echo "$output" | grep -q "$expected_content"; then
        echo "Script ${script_path} output does not contain: ${expected_content}" >&2
        echo "Actual output: $output" >&2
        return 1
    fi
}