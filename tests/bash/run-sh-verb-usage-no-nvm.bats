#!/usr/bin/env bats
# A qa-browser-test direct verb's USAGE ERRORS must be answerable by bash alone.
#
# Sibling of run-sh-help-no-nvm.bats, which established the rule for `--help` under
# #374 and estimated the nvm source at ~0.38s. On a loaded host it is far worse —
# measured here, on an otherwise idle machine:
#
#     nvm source only                10.492s
#     run.sh prep-batch (usage err)  10.378s
#     lib/common.sh only              0.830s
#
# Every verb below rejects a missing/extra argument in pure bash and never reaches
# node, but each one paid that ~10s first, because the nvm source sat above all of
# them. `prepBatch.test.mjs` and `migrateObjectsArtifact.test.mjs` spawn these exact
# invocations under `spawnSync(..., { timeout: 15000 })`. A timed-out spawnSync
# returns `status: null` and `stderr: ''` — so `expect(r.status).not.toBe(0)` still
# passes and the message assertion fails with `expected '' to match /requires a
# runDir/`. That is the whole of the "empty stderr where an error message is
# expected" symptom, and it is why the failure count moves with machine load.
#
# The guard is the trace, not the clock: pointing NVM_DIR at an empty directory
# would pass even against the broken ordering (`[ -s "$NVM_DIR/nvm.sh" ]` is simply
# false), so instead we require that `nvm.sh` never appears in an execution trace of
# a usage-error invocation.

REPO_ROOT="$(git rev-parse --show-toplevel)"
RUN_SH="${REPO_ROOT}/skills/qa-browser-test/scripts/run.sh"

# Verb invocations whose only outcome is a usage/not-found error printed by bash.
# Each entry is a single argv, space-separated. GHOST_DIR is substituted per case.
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
    # The v3 operator verbs. These forward their flags to the node CLI, but a missing or
    # nonexistent runDir is still bash's to reject before any runtime is loaded.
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

@test "run.sh verb usage errors never source nvm" {
    for invocation in "${USAGE_ERROR_INVOCATIONS[@]}"; do
        # shellcheck disable=SC2206
        local argv=(${invocation//GHOST_DIR/$GHOST_DIR})
        run bash -c "bash -x '${RUN_SH}' ${argv[*]} 2>&1 | grep -c 'nvm\.sh' || true"
        [ "${output//[[:space:]]/}" = "0" ] || {
            echo "FAILED: 'run.sh ${invocation}' reaches nvm (${output} trace hits)"
            echo "A verb that answers in pure bash must not pay ~10s for a node runtime it never starts."
            return 1
        }
    done
}

@test "run.sh verb usage errors exit nonzero with a message on stderr" {
    for invocation in "${USAGE_ERROR_INVOCATIONS[@]}"; do
        # shellcheck disable=SC2206
        local argv=(${invocation//GHOST_DIR/$GHOST_DIR})
        run bash -c "bash '${RUN_SH}' ${argv[*]} 2>&1 >/dev/null"
        [ "$status" -ne 0 ] || {
            echo "FAILED: 'run.sh ${invocation}' exited 0; expected a usage error"
            return 1
        }
        [[ "$output" == *"requires a"* || "$output" == *"takes no options"* || "$output" == *"No run found"* ]] || {
            echo "FAILED: 'run.sh ${invocation}' printed no error on stderr"
            echo "output: ${output}"
            return 1
        }
    done
}

@test "a verb that must start node actually reaches node" {
    # The complement of the guard above: deferring the runtime must not strand the node
    # path. `prep-batch` against a real directory reaches `node runStage.mjs`, which then
    # reports its own error about the empty run — the point is that it RAN.
    local run_dir
    run_dir="$(mktemp -d)"
    run bash -c "bash '${RUN_SH}' prep-batch '${run_dir}' 2>&1"
    [[ "$output" != *"command not found"* && "$output" != *"No such file or directory"* ]] || {
        echo "FAILED: prep-batch never got a node runtime"
        echo "output: ${output}"
        return 1
    }
    rm -rf "${run_dir}"
}

@test "the node path skips nvm when PATH already satisfies .nvmrc" {
    # nvm is a way to OBTAIN node, not a requirement. When a satisfying node is already on
    # PATH the source is pure cost — ~5s idle, ~10s loaded — against a ~0.4s probe.
    local run_dir
    run_dir="$(mktemp -d)"
    run bash -c "bash -x '${RUN_SH}' prep-batch '${run_dir}' 2>&1 | grep -c 'nvm\.sh' || true"
    [ "${output//[[:space:]]/}" = "0" ] || {
        echo "FAILED: sourced nvm (${output} trace hits) despite a satisfying node on PATH"
        return 1
    }
    rm -rf "${run_dir}"
}

@test "the node path falls back to nvm when PATH carries no node" {
    # The other half of the rule above: strip node from PATH and the source must happen,
    # or a non-interactive caller (CI, cron, a dispatched subagent) loses its runtime.
    local run_dir bare_path
    run_dir="$(mktemp -d)"
    bare_path="/usr/bin:/bin:/usr/sbin:/sbin"
    command -v node >/dev/null && [ -s "$HOME/.nvm/nvm.sh" ] || skip "needs nvm installed to prove the fallback"
    run bash -c "PATH='${bare_path}' bash -x '${RUN_SH}' prep-batch '${run_dir}' 2>&1 | grep -c 'nvm\.sh' || true"
    [ "${output//[[:space:]]/}" != "0" ] || {
        echo "FAILED: no node on PATH and nvm was never sourced — the fallback is gone"
        return 1
    }
    rm -rf "${run_dir}"
}
