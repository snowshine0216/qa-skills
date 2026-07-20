#!/usr/bin/env bash
# Combined test runner for qa-skills — every gate runs, then exit codes aggregate.
#
# #374: `npm test` used to be `test:vitest && test:isolation && test:bash &&
# test:bash:cleanup`. A single unhandled vitest worker error
# (`[vitest-worker]: Timeout calling "onTaskUpdate"`) makes vitest exit non-zero
# even at 0 test failures — and the `&&` short-circuit then silently skipped the
# isolation gate, the bats suite, and stray-cleanup. A measured run passed
# 8536/8536 tests, exited 1, and ran only the first of four gates. Because that
# red was read as "the known flake", a genuine isolation-gate regression could
# have ridden along undetected.
#
# So: never short-circuit. Run all four, report each one's result explicitly, and
# fail if any failed. A skipped gate is now impossible to mistake for a passing
# one — the summary lists every gate by name with its own verdict.
#
# Note `set -u` without `-e`: a failing gate must not abort the run, because the
# whole point is that later gates still execute.

set -uo pipefail

echo "🧪 Running qa-skills test suite..."
echo ""

# name|command — order matters: vitest first (longest), cleanup last.
GATES=(
    "JavaScript (vitest)|npm run test:vitest"
    "Isolation gate|npm run test:isolation"
    "Bash (bats)|npm run test:bash"
    "Bash (cleanup-strays)|npm run test:bash:cleanup"
)

RESULTS=()
OVERALL_RESULT=0

for gate in "${GATES[@]}"; do
    name="${gate%%|*}"
    command="${gate#*|}"

    echo "📋 Running ${name}..."
    if eval "$command"; then
        echo "✅ ${name} passed"
        RESULTS+=("✅ ${name}")
    else
        status=$?
        echo "❌ ${name} failed (exit ${status})"
        RESULTS+=("❌ ${name} (exit ${status})")
        OVERALL_RESULT=1
    fi
    echo ""
done

# Every gate reports, whether or not an earlier one failed. This block is the
# evidence that all four actually ran.
echo "──────── gate summary (${#GATES[@]} gates) ────────"
for result in "${RESULTS[@]}"; do
    echo "  ${result}"
done
echo ""

if [ $OVERALL_RESULT -eq 0 ]; then
    echo "🎉 All tests passed!"
else
    echo "💥 Some tests failed!"
    exit 1
fi
