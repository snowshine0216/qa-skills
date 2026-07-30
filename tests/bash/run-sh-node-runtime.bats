#!/usr/bin/env bats
# EVERY skill's run.sh must obtain node through lib/bash/nodeRuntime.sh.
#
# Fourth and last in the family. run-sh-help-no-nvm.bats (#374) fixed `--help`,
# run-sh-verb-usage-no-nvm.bats (#480) fixed the qa-browser-test verbs, and
# run-sh-usage-exec-budget.bats removed the remaining path-surgery execs. Each
# was a POINT fix, and the same defect resurfaced in a script none of them
# covered — qa-plan-gap-miner, whose no-args usage error cost ~12s against a 10s
# `spawnSync` timeout, failing 8 tests across 3 files with `expected null to be 1`
# and empty stdout.
#
# Three occurrences is enough: this guard is structural and covers the whole
# repo, so a 15th run.sh cannot reintroduce the pattern by copy-paste. The
# per-script behavioural guards above still stand; they pin ORDERING (rule 1 in
# lib/bash/nodeRuntime.sh), which is call-site-specific and not checkable here.
#
# Deliberately NOT a timing assertion: on a shared host that is precisely the
# flake this family exists to prevent. The structure is the contract.

REPO_ROOT="$(git rev-parse --show-toplevel)"
NODE_RUNTIME_LIB="${REPO_ROOT}/lib/bash/nodeRuntime.sh"

# Every skill entry point, discovered rather than listed — a new skill is covered
# the day it lands, which a hand-maintained array cannot promise.
all_run_sh() {
    find "${REPO_ROOT}/skills" -name run.sh -type f | sort
}

# A harness that sources the helper and calls it under the same strict mode the
# real run.sh scripts use, so an errexit regression fails here.
write_harness() {
    local dir="$1" nvmrc="${2:-}"
    cat > "${dir}/harness.sh" <<HARNESS
#!/usr/bin/env bash
set -Eeuo pipefail
${nvmrc:+NODE_RUNTIME_NVMRC='${nvmrc}'}
source '${NODE_RUNTIME_LIB}'
load_node_runtime
echo "HARNESS_OK"
HARNESS
}

# A stub `node` reporting an arbitrary version, so these tests assert the helper's
# logic rather than whatever node this host happens to carry.
stub_node() {
    local dir="$1" version="$2"
    mkdir -p "${dir}/bin"
    printf '#!/usr/bin/env bash\necho "%s"\n' "${version}" > "${dir}/bin/node"
    chmod +x "${dir}/bin/node"
}

# Traces the harness under a given PATH and sets $trace_hits to the number of
# nvm.sh mentions. Invokes bash by ABSOLUTE path and insists the harness actually
# reached its last line: an unusable PATH (or any early abort) produces zero
# trace hits, which would otherwise read as "the fast path was taken" and pass
# every skip-nvm assertion vacuously. This bit once already.
run_harness_trace() {
    local search_path="$1"
    local log="${TMP}/trace.log"
    PATH="${search_path}" /bin/bash -x "${TMP}/harness.sh" > "${log}" 2>&1 || true
    grep -q 'HARNESS_OK' "${log}" || {
        echo "FAILED: harness never ran to completion under PATH=${search_path}"
        echo "--- trace ---"
        cat "${log}"
        return 1
    }
    trace_hits="$(grep -c 'nvm\.sh' "${log}" || true)"
    trace_hits="${trace_hits//[[:space:]]/}"
}

setup() {
    TMP="$(mktemp -d)"
}

teardown() {
    [ -n "${TMP:-}" ] && rm -rf "${TMP}"
}

@test "the shared node-runtime helper exists" {
    [ -f "${NODE_RUNTIME_LIB}" ] || {
        echo "FAILED: ${NODE_RUNTIME_LIB} is missing"
        return 1
    }
}

@test "no skill run.sh sources nvm directly" {
    local offenders=()
    while IFS= read -r script; do
        if grep -q 'nvm\.sh' "${script}"; then
            offenders+=("${script#"${REPO_ROOT}/"}")
        fi
    done < <(all_run_sh)
    [ "${#offenders[@]}" -eq 0 ] || {
        echo "FAILED: ${#offenders[@]} run.sh script(s) source nvm directly:"
        printf '  %s\n' "${offenders[@]}"
        echo
        echo "Sourcing nvm.sh costs ~9s of WALL clock under load for ~0.24s of CPU,"
        echo "and it is unnecessary whenever PATH already carries a node satisfying"
        echo ".nvmrc. Replace the inline block with:"
        echo "    source \"\${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh\""
        echo "and call load_node_runtime on the paths that actually invoke node."
        return 1
    }
}

@test "every run.sh that invokes node loads a node runtime first" {
    local offenders=()
    while IFS= read -r script; do
        # `node` as a command, not the word inside a comment or a filename.
        grep -qE '(^|[^[:alnum:]_/-])node[[:space:]]+"?\$' "${script}" || continue
        grep -q 'load_node_runtime' "${script}" || offenders+=("${script#"${REPO_ROOT}/"}")
    done < <(all_run_sh)
    [ "${#offenders[@]}" -eq 0 ] || {
        echo "FAILED: ${#offenders[@]} run.sh script(s) invoke node without loading a runtime:"
        printf '  %s\n' "${offenders[@]}"
        echo "A non-interactive caller (CI, cron, a dispatched subagent) may have no node on PATH."
        return 1
    }
}

@test "helper skips nvm when PATH already satisfies .nvmrc" {
    stub_node "${TMP}" 'v22.11.0'
    printf '22\n' > "${TMP}/.nvmrc"
    write_harness "${TMP}" "${TMP}/.nvmrc"
    run_harness_trace "${TMP}/bin:${PATH}"
    [ "${trace_hits}" = "0" ] || {
        echo "FAILED: reached the nvm fallback (${trace_hits} trace hits) despite node v22 on PATH"
        return 1
    }
}

@test "helper falls back to nvm when PATH node is older than .nvmrc" {
    stub_node "${TMP}" 'v18.20.0'
    printf '22\n' > "${TMP}/.nvmrc"
    write_harness "${TMP}" "${TMP}/.nvmrc"
    run_harness_trace "${TMP}/bin:${PATH}"
    [ "${trace_hits}" != "0" ] || {
        echo "FAILED: node v18 does not satisfy .nvmrc 22, but the nvm fallback was never reached"
        return 1
    }
}

@test "helper falls back to nvm when PATH carries no node at all" {
    # The cron/CI/dispatched-subagent case the fallback exists for. Same bare
    # PATH as run-sh-verb-usage-no-nvm.bats uses for its own fallback case.
    local bare_path="/usr/bin:/bin:/usr/sbin:/sbin"
    PATH="${bare_path}" command -v node >/dev/null && skip "this host has node in ${bare_path}"
    printf '22\n' > "${TMP}/.nvmrc"
    write_harness "${TMP}" "${TMP}/.nvmrc"
    run_harness_trace "${bare_path}"
    [ "${trace_hits}" != "0" ] || {
        echo "FAILED: no node on PATH and the nvm fallback was never reached"
        return 1
    }
}

@test "helper returns 0 under set -Eeuo pipefail when nvm is absent" {
    # The trap the inline blocks kept falling into: `[ -s x ] && . x` as a
    # function's last statement makes a missing nvm.sh the function's exit
    # status, which errexit propagates to the caller.
    stub_node "${TMP}" 'v18.20.0' # too old, so the fallback is definitely taken
    printf '22\n' > "${TMP}/.nvmrc"
    write_harness "${TMP}" "${TMP}/.nvmrc"
    run env NVM_DIR="${TMP}/no-nvm-here" PATH="${TMP}/bin:${PATH}" /bin/bash "${TMP}/harness.sh"
    [ "$status" -eq 0 ] || {
        echo "FAILED: harness exited ${status} with nvm absent; load_node_runtime must return 0"
        echo "output: ${output}"
        return 1
    }
    [[ "$output" == *"HARNESS_OK"* ]] || {
        echo "FAILED: execution stopped inside load_node_runtime — output: ${output}"
        return 1
    }
}

@test "helper treats a junk or absent .nvmrc as the documented floor of 22" {
    # Accepting ANY node when .nvmrc is unparseable is the unsafe direction, so
    # both spellings must still reject node v18.
    stub_node "${TMP}" 'v18.20.0'
    printf 'lts/hydrogen\n' > "${TMP}/.nvmrc"
    write_harness "${TMP}" "${TMP}/.nvmrc"
    run_harness_trace "${TMP}/bin:${PATH}"
    [ "${trace_hits}" != "0" ] || {
        echo "FAILED: junk .nvmrc accepted node v18; the floor must default to 22"
        return 1
    }

    write_harness "${TMP}" "${TMP}/absent-nvmrc"
    run_harness_trace "${TMP}/bin:${PATH}"
    [ "${trace_hits}" != "0" ] || {
        echo "FAILED: absent .nvmrc accepted node v18; the floor must default to 22"
        return 1
    }
}

@test "helper accepts a 'v'-prefixed .nvmrc and a newer major" {
    stub_node "${TMP}" 'v25.1.0'
    printf 'v22\n' > "${TMP}/.nvmrc"
    write_harness "${TMP}" "${TMP}/.nvmrc"
    run_harness_trace "${TMP}/bin:${PATH}"
    [ "${trace_hits}" = "0" ] || {
        echo "FAILED: node v25 satisfies a 'v22' floor, but the nvm fallback was reached"
        return 1
    }
}
