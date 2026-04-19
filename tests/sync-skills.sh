#!/usr/bin/env bash
# tests/sync-skills.sh — Tests for scripts/sync-skills.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SYNC_SCRIPT="$SCRIPT_DIR/scripts/sync-skills.sh"

# Test utilities
setup_test_env() {
    TEST_DIR=$(mktemp -d)
    mkdir -p "$TEST_DIR/.claude/skills" "$TEST_DIR/.github/skills"
    echo "$TEST_DIR"
}

cleanup_test_env() {
    [ -n "${TEST_DIR:-}" ] && rm -rf "$TEST_DIR"
}

assert_equal() {
    local expected="$1"
    local actual="$2"
    local msg="${3:-Assertion failed}"

    if [ "$expected" != "$actual" ]; then
        echo "FAIL: $msg"
        echo "  Expected: '$expected'"
        echo "  Actual:   '$actual'"
        return 1
    fi
    echo "PASS: $msg"
}

assert_file_exists() {
    local file="$1"
    local msg="${2:-File should exist: $file}"

    if [ ! -f "$file" ]; then
        echo "FAIL: $msg"
        return 1
    fi
    echo "PASS: $msg"
}

assert_dir_exists() {
    local dir="$1"
    local msg="${2:-Directory should exist: $dir}"

    if [ ! -d "$dir" ]; then
        echo "FAIL: $msg"
        return 1
    fi
    echo "PASS: $msg"
}

# Test 1: Script exists and is executable
test_script_exists() {
    echo "Test 1: Script exists and is executable"
    assert_file_exists "$SYNC_SCRIPT" "Sync script should exist"
    [ -x "$SYNC_SCRIPT" ] || {
        echo "FAIL: Script should be executable"
        return 1
    }
    echo "PASS: Script is executable"
}

# Test 2: Help output
test_help_output() {
    echo "Test 2: Help output"
    local help_output
    help_output=$("$SYNC_SCRIPT" --help 2>&1 || true)

    if [[ "$help_output" =~ "Usage:" ]]; then
        echo "PASS: Help output contains usage information"
    else
        echo "FAIL: Help output should contain usage information"
        echo "Actual output: $help_output"
        return 1
    fi
}

# Test 3: List differences functionality
test_list_differences() {
    echo "Test 3: List differences functionality"
    TEST_DIR=$(setup_test_env)
    trap cleanup_test_env EXIT

    # Create test skill in .claude/skills
    mkdir -p "$TEST_DIR/.claude/skills/test-skill"
    echo "# Test Skill" > "$TEST_DIR/.claude/skills/test-skill/SKILL.md"

    # Create symlink (should be ignored)
    ln -s "../../skills/real-skill" "$TEST_DIR/.claude/skills/symlinked-skill"

    # Run list command
    cd "$TEST_DIR"
    local output
    # Pass the test directory to the script
    output=$(SCRIPT_DIR="$TEST_DIR" "$SYNC_SCRIPT" --list 2>&1 || true)

    if [[ "$output" =~ "test-skill" ]]; then
        echo "PASS: List output includes actual skill directory"
    else
        echo "FAIL: List output should include actual skill directory"
        echo "Output: $output"
        return 1
    fi

    if [[ "$output" =~ "symlinked-skill" ]]; then
        echo "FAIL: List output should not include symlinked directories"
        return 1
    else
        echo "PASS: List output excludes symlinked directories"
    fi
}

# Test 4: Dry run sync
test_dry_run_sync() {
    echo "Test 4: Dry run sync"
    TEST_DIR=$(setup_test_env)
    trap cleanup_test_env EXIT

    # Create test skill in .claude/skills
    mkdir -p "$TEST_DIR/.claude/skills/test-skill"
    echo "# Test Skill" > "$TEST_DIR/.claude/skills/test-skill/SKILL.md"
    echo "# Reference" > "$TEST_DIR/.claude/skills/test-skill/reference.md"

    cd "$TEST_DIR"
    local output
    output=$(SCRIPT_DIR="$TEST_DIR" "$SYNC_SCRIPT" --dry-run --claude-to-github 2>&1 || true)

    if [[ "$output" =~ "test-skill" ]]; then
        echo "PASS: Dry run shows what would be copied"
    else
        echo "FAIL: Dry run should show what would be copied"
        echo "Output: $output"
        return 1
    fi

    # Verify no actual copy happened
    if [ -d "$TEST_DIR/.github/skills/test-skill" ]; then
        echo "FAIL: Dry run should not actually copy files"
        return 1
    else
        echo "PASS: Dry run does not actually copy files"
    fi
}

# Test 5: Actual sync from claude to github
test_sync_claude_to_github() {
    echo "Test 5: Actual sync from claude to github"
    TEST_DIR=$(setup_test_env)
    trap cleanup_test_env EXIT

    # Create test skill in .claude/skills
    mkdir -p "$TEST_DIR/.claude/skills/test-skill"
    echo "# Test Skill" > "$TEST_DIR/.claude/skills/test-skill/SKILL.md"
    echo "# Reference" > "$TEST_DIR/.claude/skills/test-skill/reference.md"

    cd "$TEST_DIR"
    SCRIPT_DIR="$TEST_DIR" "$SYNC_SCRIPT" --claude-to-github --force

    # Verify files were copied
    assert_file_exists "$TEST_DIR/.github/skills/test-skill/SKILL.md" "SKILL.md should be copied"
    assert_file_exists "$TEST_DIR/.github/skills/test-skill/reference.md" "reference.md should be copied"

    # Verify content matches
    local claude_content github_content
    claude_content=$(cat "$TEST_DIR/.claude/skills/test-skill/SKILL.md")
    github_content=$(cat "$TEST_DIR/.github/skills/test-skill/SKILL.md")
    assert_equal "$claude_content" "$github_content" "Content should match after sync"
}

# Test 6: Detect conflicts
test_detect_conflicts() {
    echo "Test 6: Detect conflicts"
    TEST_DIR=$(setup_test_env)
    trap cleanup_test_env EXIT

    # Create same skill in both directories with different content
    mkdir -p "$TEST_DIR/.claude/skills/test-skill" "$TEST_DIR/.github/skills/test-skill"
    echo "# Claude Version" > "$TEST_DIR/.claude/skills/test-skill/SKILL.md"
    echo "# GitHub Version" > "$TEST_DIR/.github/skills/test-skill/SKILL.md"

    cd "$TEST_DIR"
    local output exit_code
    output=$(SCRIPT_DIR="$TEST_DIR" "$SYNC_SCRIPT" --list 2>&1 || true)
    exit_code=$?

    if [[ "$output" =~ "CONFLICT" ]] || [[ "$output" =~ "conflict" ]]; then
        echo "PASS: Conflicts are detected and reported"
    else
        echo "FAIL: Conflicts should be detected and reported"
        echo "Output: $output"
        return 1
    fi
}

# Run all tests
main() {
    echo "Running sync-skills.sh tests..."
    echo "================================="

    local failed=0

    test_script_exists || ((failed++))
    echo

    test_help_output || ((failed++))
    echo

    test_list_differences || ((failed++))
    echo

    test_dry_run_sync || ((failed++))
    echo

    test_sync_claude_to_github || ((failed++))
    echo

    test_detect_conflicts || ((failed++))
    echo

    echo "================================="
    if [ $failed -eq 0 ]; then
        echo "All tests passed!"
        return 0
    else
        echo "$failed test(s) failed!"
        return 1
    fi
}

# Only run tests if script is executed directly
if [ "${BASH_SOURCE[0]}" = "${0}" ]; then
    main "$@"
fi