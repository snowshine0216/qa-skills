#!/usr/bin/env bats
# #374: `run.sh --help` must be answerable by bash alone.
#
# These scripts source nvm at the top, which costs ~0.38s — effectively 100% of a
# --help invocation, since the usage text is a static heredoc that never invokes
# node. Test suites spawn `bash run.sh --help` repeatedly, so on a saturated host
# that per-spawn cost is what gets children signal-killed (`spawnSync` returning
# `status: null`), which read as flaky tests for several full-suite runs.
#
# Hoisting the usage heredoc above the environment setup also removed a real
# breakage: `daily-update --help` previously exited 1 with NO output inside a
# linked git worktree, because its bash env resolution aborts under `set -e` when
# neither <worktree>/.env nor ~/.qa-skills/.env exists. --help now answers before
# any of that runs.
#
# The guard: point NVM_DIR at an empty directory (so sourcing nvm is impossible)
# and require --help to still succeed and print usage. This fails if anyone moves
# the help handler back below the nvm source.

REPO_ROOT="$(git rev-parse --show-toplevel)"

# run.sh scripts whose --help is answered by a pure-bash heredoc.
# Deliberately excluded: fix-tracker and strategy-object-inventory answer --help by
# invoking `node cli.mjs`, so they genuinely require nvm and cannot be hoisted.
HELP_ONLY_BASH_SCRIPTS=(
    "skills/qa-plan-orchestrator/scripts/run.sh"
    "skills/daily-update/scripts/run.sh"
    "skills/qa-plan-gap-miner/scripts/run.sh"
    "skills/qa-browser-test/scripts/run.sh"
    "skills/strategy-knowledge/scripts/run.sh"
)

setup() {
    EMPTY_NVM="$(mktemp -d)"
}

teardown() {
    [ -n "${EMPTY_NVM:-}" ] && rm -rf "$EMPTY_NVM"
}

@test "run.sh --help succeeds and prints usage with nvm unavailable" {
    for script in "${HELP_ONLY_BASH_SCRIPTS[@]}"; do
        run env NVM_DIR="$EMPTY_NVM" bash "${REPO_ROOT}/${script}" --help
        [ "$status" -eq 0 ] || {
            echo "FAILED: ${script} --help exited ${status} without nvm"
            echo "output: ${output}"
            return 1
        }
        [[ "$output" == *"Usage"* || "$output" == *"usage"* ]] || {
            echo "FAILED: ${script} --help printed no usage text without nvm"
            echo "output: ${output}"
            return 1
        }
    done
}

@test "run.sh --help never sources nvm" {
    for script in "${HELP_ONLY_BASH_SCRIPTS[@]}"; do
        # bash -x traces every command; sourcing nvm.sh would appear in the trace.
        run bash -c "bash -x '${REPO_ROOT}/${script}' --help 2>&1 | grep -c 'nvm\.sh' || true"
        [ "${output//[[:space:]]/}" = "0" ] || {
            echo "FAILED: ${script} --help still reaches nvm (${output} trace hits)"
            echo "The usage heredoc must be hoisted above the nvm source."
            return 1
        }
    done
}

@test "qa-plan-orchestrator help documents positive sibling-plan opt-in" {
    run env NVM_DIR="$EMPTY_NVM" bash "${REPO_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh" --help
    [ "$status" -eq 0 ]
    [[ "$output" == *"--with-sibling-plans"* ]]
    [[ "$output" == *"Default is disabled"* ]]
}

@test "qa-plan-orchestrator help documents execution-gate assignments input" {
    run env NVM_DIR="$EMPTY_NVM" bash "${REPO_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh" --help
    [ "$status" -eq 0 ]
    [[ "$output" == *"--execution-gate-assignments-file <path>"* ]]
}

@test "qa-plan-orchestrator rejects conflicting positive and legacy sibling switches before starting a run" {
    run env FQPO_ENABLE_SIBLING_PLANS=1 FQPO_NO_SIBLING_PLANS=1 \
        bash "${REPO_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh" TEST-SIBLING-CONFLICT
    [ "$status" -eq 1 ]
    [[ "$output" == *"conflicts with deprecated FQPO_NO_SIBLING_PLANS"* ]]
}
