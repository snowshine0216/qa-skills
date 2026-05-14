#!/usr/bin/env bash
# Combined test runner for qa-skills
# Runs both vitest (JavaScript) and bats (bash) tests

set -euo pipefail

echo "🧪 Running qa-skills test suite..."
echo ""

# Function to run a test command with proper error handling
run_test_suite() {
    local name="$1"
    local command="$2"

    echo "📋 Running $name tests..."
    if eval "$command"; then
        echo "✅ $name tests passed"
    else
        echo "❌ $name tests failed"
        return 1
    fi
    echo ""
}

# Track overall result
OVERALL_RESULT=0

# Run JavaScript tests (vitest only — `npm test` also runs bats, which we run
# separately below; use `npm run test:vitest` so each suite runs exactly once).
if ! run_test_suite "JavaScript (vitest)" "npm run test:vitest"; then
    OVERALL_RESULT=1
fi

# Run bash tests
if ! run_test_suite "Bash (bats)" "npm run test:bash"; then
    OVERALL_RESULT=1
fi

# Run standalone bash test scripts
if ! run_test_suite "Bash (cleanup-strays)" "bash tests/qa-cleanup-strays.sh"; then
    OVERALL_RESULT=1
fi

# Summary
if [ $OVERALL_RESULT -eq 0 ]; then
    echo "🎉 All tests passed!"
else
    echo "💥 Some tests failed!"
    exit 1
fi