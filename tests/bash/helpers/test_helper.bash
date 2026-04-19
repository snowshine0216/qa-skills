#!/usr/bin/env bash
# Bats test helper utilities for qa-skills
# Load this file in test setup to get common utilities

# Mark as loaded
export TEST_HELPER_LOADED=true

# Common test utilities

# Set up a temporary directory for test isolation
setup_test_dir() {
    local test_name="$1"
    # Use bats built-in temp directory if available, otherwise create one
    if [[ -n "${BATS_TEST_TMPDIR:-}" ]]; then
        TEST_DIR="${BATS_TEST_TMPDIR}"
    else
        TEST_DIR="$(mktemp -d)"
    fi
    export TEST_DIR
}

# Clean up test directory
cleanup_test_dir() {
    if [[ -n "${TEST_DIR:-}" ]] && [[ "${TEST_DIR}" != "/" ]]; then
        rm -rf "${TEST_DIR}"
    fi
}

# Assert that a command exists
assert_command_exists() {
    local cmd="$1"
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "Command not found: $cmd" >&2
        return 1
    fi
}

# Assert that a file contains specific content
assert_file_contains() {
    local file="$1"
    local content="$2"
    if ! grep -q "$content" "$file"; then
        echo "File $file does not contain: $content" >&2
        return 1
    fi
}

# Assert that a directory exists
assert_directory_exists() {
    local dir="$1"
    if [[ ! -d "$dir" ]]; then
        echo "Directory does not exist: $dir" >&2
        return 1
    fi
}

# Set up common environment variables for qa-skills testing
setup_qa_skills_env() {
    # Export test-friendly environment
    export QA_SKILLS_TEST_MODE=true
    export NODE_ENV=test

    # Disable external services in test mode
    export SKIP_EXTERNAL_CALLS=true
    export DRY_RUN=true
}