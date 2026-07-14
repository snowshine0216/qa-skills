#!/usr/bin/env bats
# Item 003 fix round 1, finding 1: run.sh's phase4c gate must key off the task's STAMPED
# drafting_mode (task.json) when present, never solely off the live FQPO_EXHAUSTIVE_DRAFT env
# var — a task stamped "legacy" must not dispatch phase4c even if the env is transiently "1",
# and a task stamped "exhaustive" must dispatch phase4c even if the env has since reverted.
# Falls back to the env var only when task.json has no stamp yet (pre-003 runs).
#
# This test exercises the exact node one-liner embedded in run.sh (kept in lock-step below)
# against fixture task.json files, independent of the full run.sh pipeline (which needs live
# Jira/Feishu credentials to execute end-to-end).

load helpers/test_helper

read_drafting_mode() {
  local task_json="$1"
  node -e '
    try {
      const task = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
      process.stdout.write(task.drafting_mode === "exhaustive" || task.drafting_mode === "legacy" ? task.drafting_mode : "");
    } catch { process.stdout.write(""); }
  ' "${task_json}" 2>/dev/null
}

@test "reads drafting_mode=exhaustive from a stamped task.json" {
    setup_test_dir "phase4c_gate_exhaustive"
    echo '{"feature_id":"F1","drafting_mode":"exhaustive"}' > "${TEST_DIR}/task.json"
    run read_drafting_mode "${TEST_DIR}/task.json"
    [ "$status" -eq 0 ]
    [ "$output" = "exhaustive" ]
    cleanup_test_dir
}

@test "reads drafting_mode=legacy from a stamped task.json" {
    setup_test_dir "phase4c_gate_legacy"
    echo '{"feature_id":"F1","drafting_mode":"legacy"}' > "${TEST_DIR}/task.json"
    run read_drafting_mode "${TEST_DIR}/task.json"
    [ "$status" -eq 0 ]
    [ "$output" = "legacy" ]
    cleanup_test_dir
}

@test "returns empty for a task.json with no stamp (pre-003 back-compat)" {
    setup_test_dir "phase4c_gate_no_stamp"
    echo '{"feature_id":"F1"}' > "${TEST_DIR}/task.json"
    run read_drafting_mode "${TEST_DIR}/task.json"
    [ "$status" -eq 0 ]
    [ "$output" = "" ]
    cleanup_test_dir
}

@test "returns empty for a missing task.json (never dispatched phase4c gate crashes bash)" {
    setup_test_dir "phase4c_gate_missing_file"
    run read_drafting_mode "${TEST_DIR}/does-not-exist.json"
    [ "$status" -eq 0 ]
    [ "$output" = "" ]
    cleanup_test_dir
}

@test "returns empty for a garbage drafting_mode value (treated as unstamped -> legacy)" {
    setup_test_dir "phase4c_gate_garbage_stamp"
    echo '{"feature_id":"F1","drafting_mode":"bogus"}' > "${TEST_DIR}/task.json"
    run read_drafting_mode "${TEST_DIR}/task.json"
    [ "$status" -eq 0 ]
    [ "$output" = "" ]
    cleanup_test_dir
}

@test "run.sh's phase4c gate dispatches ONLY on an explicit exhaustive stamp" {
    run grep -c "PHASE4C_DRAFTING_MODE" "${QA_SKILLS_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh"
    [ "$status" -eq 0 ]
    [ "$output" -gt 0 ]
    run grep -B1 'run_phase phase4c' "${QA_SKILLS_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh"
    [ "$status" -eq 0 ]
    [[ "$output" == *'"exhaustive"'* ]]
}

# Item 003 fix round 2, finding 2: an UNSTAMPED task.json must mean LEGACY (skip 4c) with a
# loud warning — never a live-env fallback. The only reachable live path of the old fallback
# was the corrupting one: a pre-003 in-flight run resumed with FQPO_EXHAUSTIVE_DRAFT=1 would
# dispatch 4c against a legacy 4a draft with every validator still in legacy mode and no
# contradiction warning (the stamp is written at phase 3, so any run that reaches this gate
# fresh ALWAYS carries a stamp — unstamped == pre-003 in-flight, which is legacy by
# definition).
@test "run.sh's phase4c gate never falls back to FQPO_EXHAUSTIVE_DRAFT to DISPATCH phase4c" {
    # No line sequence anywhere in run.sh may guard `run_phase phase4c` with the env var.
    run grep -B3 'run_phase phase4c' "${QA_SKILLS_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh"
    [ "$status" -eq 0 ]
    [[ "$output" != *'FQPO_EXHAUSTIVE_DRAFT'* ]]
}

@test "run.sh's phase4c gate warns loudly when the env var is set but task.json carries no stamp" {
    run grep -A2 -F 'elif [[ -z "${PHASE4C_DRAFTING_MODE}"' "${QA_SKILLS_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh"
    [ "$status" -eq 0 ]
    [[ "$output" == *'no drafting_mode stamp'* ]]
    [[ "$output" == *'LEGACY'* ]]
    [[ "$output" != *'run_phase phase4c'* ]]
}
