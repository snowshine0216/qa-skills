#!/usr/bin/env bats
# A qa-browser-test verb's USAGE ERRORS must not fork external helper binaries.
#
# Third in the family after run-sh-help-no-nvm.bats (#374, `--help`) and
# run-sh-verb-usage-no-nvm.bats (the direct verbs). Those two removed the nvm
# source from paths that never start node. This one removes the remaining
# external `exec`s from the same paths, for the same reason and a measured cause.
#
# WHY EXEC COUNT IS THE RIGHT BUDGET. On a saturated host it is process CREATION
# that amplifies, not the work a process does. Measured on this 14-core host with
# two concurrent full-suite vitest runs, sampling from a plain shell:
#
#     bare `bash -c exit`                     0.25s   (idle: ~0.005s — 50x)
#     `git rev-parse` alone                   0.20s
#     EIGHT `$(cd X && pwd)` subshells        0.26s   (~= one bash: forks are free)
#     `source lib/common.sh`                  1.05s
#     `run.sh ensure-lanes-authed` (usage)    1.46s
#     `node runStage.mjs` (usage)             0.33s   (idle: 0.22s — 1.5x)
#
# Read those together and the shape is unambiguous: a subshell FORK is nearly
# free, while every EXEC of an external binary costs ~0.25s under that load. The
# usage-error path exec'd five (bash, dirname, dirname, git, dirname) and so cost
# ~5x a bare bash — while the node CLI, which execs ONE process, barely moved.
# That is why a pure-bash error message that takes 50ms idle can take seconds
# under load, and why `spawnSync(..., { timeout })` in the batch suites moved
# with the load of OTHER worktrees rather than with anything in this repo.
#
# `dirname` is the whole of the removable cost here: it answers a question bash's
# own `${var%/*}` answers without a process. `git` stays — it resolves the MAIN
# worktree root, which is a correctness rule (see lib/run-trace/mainRoot.sh), not
# a convenience, and tests/run_trace_main_root.sh pins it.
#
# The guard is the trace, not the clock: timing assertions on a shared host are
# exactly the flake this file exists to prevent.

REPO_ROOT="$(git rev-parse --show-toplevel)"
RUN_SH="${REPO_ROOT}/skills/qa-browser-test/scripts/run.sh"

# Externals that pure bash can answer. Anything here appearing in an execution
# trace of a usage-error invocation is a process spawned to do string surgery.
BANNED_EXTERNALS="dirname|basename"

# Same corpus as run-sh-verb-usage-no-nvm.bats: every invocation whose only
# outcome is an error printed by bash, with no node process ever started.
USAGE_ERROR_INVOCATIONS=(
    "--status"
    "--repro-report"
    "migrate-run-artifacts"
    "ensure-lanes-authed"
    "prep-batch"
    "dispatch-batch"
    "commit-batch"
    "migrate-run-artifacts GHOST_DIR"
    "ensure-lanes-authed GHOST_DIR"
    "prep-batch GHOST_DIR"
    "dispatch-batch GHOST_DIR"
    "commit-batch GHOST_DIR"
    "migrate-run-artifacts GHOST_DIR --force"
    "ensure-lanes-authed GHOST_DIR --force"
    "prep-batch GHOST_DIR --force"
    "dispatch-batch GHOST_DIR --force"
    "commit-batch GHOST_DIR --force"
    "waive-gate"
    "reingest-unit"
    "record-manual-gate"
    "reset-dependency-classification"
    "waive-gate GHOST_DIR"
    "reingest-unit GHOST_DIR"
    "record-manual-gate GHOST_DIR"
    "reset-dependency-classification GHOST_DIR"
)

setup() {
    GHOST_DIR="$(mktemp -d)/never-created"
}

@test "run.sh verb usage errors fork no path-surgery binaries" {
    for invocation in "${USAGE_ERROR_INVOCATIONS[@]}"; do
        # shellcheck disable=SC2206
        local argv=(${invocation//GHOST_DIR/$GHOST_DIR})
        # `^\++ cmd ` anchors on xtrace's own depth marker, so a path that merely
        # CONTAINS the word (…/lib/dirname-ish/…) cannot register as a call.
        run bash -c "bash -x '${RUN_SH}' ${argv[*]} 2>&1 >/dev/null | grep -cE '^\++ (${BANNED_EXTERNALS}) ' || true"
        [ "${output//[[:space:]]/}" = "0" ] || {
            echo "FAILED: 'run.sh ${invocation}' forked ${output} path-surgery binary call(s)"
            echo "Each external exec costs ~0.25s under two concurrent suite runs."
            echo "Bash answers these with \${var%/*} / \${var##*/} and no process."
            return 1
        }
    done
}

@test "the node path forks no path-surgery binaries either" {
    # The complement: the saving must not be an artifact of the usage branch
    # returning early. A verb that DOES reach node walks the same prologue.
    local run_dir
    run_dir="$(mktemp -d)"
    run bash -c "bash -x '${RUN_SH}' prep-batch '${run_dir}' 2>&1 >/dev/null | grep -cE '^\++ (${BANNED_EXTERNALS}) ' || true"
    [ "${output//[[:space:]]/}" = "0" ] || {
        echo "FAILED: the node path forked ${output} path-surgery binary call(s)"
        return 1
    }
    rm -rf "${run_dir}"
}

@test "SCRIPT_DIR still resolves correctly from every invocation spelling" {
    # The exec being removed is `dirname`, whose replacement is parameter
    # expansion — so the shapes that distinguish them are the contract. A wrong
    # SCRIPT_DIR does not fail loudly; it silently runs another checkout's code.
    #
    # `--status` with no RUN_ID is answered by bash alone, so a broken SCRIPT_DIR
    # would surface as a source/lookup failure rather than this exact message.
    local expected="requires a RUN_ID"

    run bash -c "cd '${REPO_ROOT}/skills/qa-browser-test/scripts' && bash run.sh --status 2>&1 >/dev/null"
    [[ "$output" == *"${expected}"* ]] || {
        echo "FAILED: bare relative spelling (bash run.sh) — output: ${output}"
        return 1
    }

    run bash -c "cd '${REPO_ROOT}/skills/qa-browser-test/scripts' && bash ./run.sh --status 2>&1 >/dev/null"
    [[ "$output" == *"${expected}"* ]] || {
        echo "FAILED: dot-relative spelling (bash ./run.sh) — output: ${output}"
        return 1
    }

    run bash -c "cd / && bash '${RUN_SH}' --status 2>&1 >/dev/null"
    [[ "$output" == *"${expected}"* ]] || {
        echo "FAILED: absolute spelling from / — output: ${output}"
        return 1
    }

    run bash -c "cd '${REPO_ROOT}' && bash skills/qa-browser-test/scripts/run.sh --status 2>&1 >/dev/null"
    [[ "$output" == *"${expected}"* ]] || {
        echo "FAILED: nested relative spelling — output: ${output}"
        return 1
    }
}
