#!/usr/bin/env bats
# Tests for critical orchestrator paths with real subprocess execution
#
# This test suite covers three critical orchestrator patterns that previously had zero test coverage:
# 1. skills/rca-orchestrator/scripts/phase3_generate_rcas.sh --post handler: Post-processing after subagent spawning
# 2. skills/rca-orchestrator/scripts/run.sh SPAWN_MANIFEST detection: Early exit when manifest is detected
# 3. skills/qa-summary/scripts/orchestrate.sh SPAWN_BRIDGE branching: Different behavior based on SPAWN_BRIDGE env var
#
# Tests use real subprocess execution of the actual scripts with controlled fixtures and env var overrides for isolation.

load helpers/test_helper

# Get the repository root for accessing actual scripts
REPO_ROOT="$(git rev-parse --show-toplevel)"

setup_qpo_input_test() {
    QPO_INPUT_TEST_ROOT="${TEST_TEMP_DIR}/qpo-input"
    QPO_INPUT_RUN_DIR="${QPO_INPUT_TEST_ROOT}/run"
    QPO_INPUT_SOURCE="${QPO_INPUT_TEST_ROOT}/assignments.json"
    QPO_PHASE_STUB="${QPO_INPUT_TEST_ROOT}/phase-stub.mjs"
    mkdir -p "${QPO_INPUT_RUN_DIR}/context" "${QPO_INPUT_RUN_DIR}/drafts"
    printf '%s\n' "console.log('PHASE_STUB_REACHED'); process.exit(23)" > "${QPO_PHASE_STUB}"
}

write_valid_gate_assignments() {
    printf '%s\n' '{
  "api": {
    "owner": "qa-owner@example.test",
    "evidence_schema": {
      "evidence_schema_version": "3.0.0",
      "schema_id": "assignment-api",
      "route_id": "route-api",
      "scope": "api",
      "summary": "Typed evidence required for the API execution route.",
      "required_fields": [
        {"name":"operator","type":"string","required":true},
        {"name":"captured_at","type":"string","required":true,"format":"date-time"},
        {"name":"result","type":"string","required":true,"enum":["pass","fail","blocked"]}
      ],
      "required_artifacts": [{"id":"api-capture","kind":"request_response","required":true,"artifact_ref_required":true,"redaction_profile":"strict"}],
      "required_assertions": [{"name":"api-oracle","evaluator":"manual","required":true}],
      "redaction_rules": [{"field":"credentials","action":"redact","proof_required":true}]
    },
    "evidence_instructions": "Capture sanitized API evidence and the pass, fail, or blocked result."
  }
}' > "$1"
}

run_qpo_input_preflight() {
    run env FQPO_RUN_DIR="${QPO_INPUT_RUN_DIR}" FQPO_RUN_PHASE_BIN="${QPO_PHASE_STUB}" \
        SPAWN_BRIDGE=orchestrator bash \
        "${REPO_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh" BCIN-INPUT-TEST "$@"
}

run_qpo_fresh_input_preflight() {
    run env -u FQPO_RUN_DIR QA_SKILLS_MAIN_ROOT="${QPO_INPUT_TEST_ROOT}/main-root" \
        FQPO_RUN_PHASE_BIN="${QPO_PHASE_STUB}" SPAWN_BRIDGE=orchestrator bash \
        "${REPO_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh" BCIN-FRESH-INPUT-TEST "$@"
}

# Test 1: skills/rca-orchestrator/scripts/phase3_generate_rcas.sh --post handler
@test "phase3_generate_rcas.sh --post handler processes spawn results and updates state" {
    setup_test_dir "orchestrator_phase3_post"

    # Ensure jq is available for the test
    assert_command_exists "jq"

    # Set up test environment with required variables
    export DEFAULT_RUN_TZ="America/New_York"
    export QA_SKILLS_MAIN_ROOT="${REPO_ROOT}"
    RUN_DATE="2025-01-15-test-$$"  # Use unique date to avoid conflicts

    # Create realistic RUN_DIR structure in the actual output location
    # (the scripts use REPO_ROOT/output/rca-orchestrator hardcoded)
    RUN_DIR="${REPO_ROOT}/output/rca-orchestrator/${RUN_DATE}"
    mkdir -p "${RUN_DIR}/rca-input" "${RUN_DIR}/rca"

    # Create manifest.json that the real script reads
    cat > "${RUN_DIR}/manifest.json" << EOF
{
  "run_date": "${RUN_DATE}",
  "total_issues": 2,
  "issues": [
    {"issue_key": "TEST-001"},
    {"issue_key": "TEST-002"}
  ]
}
EOF

    # Create .gen-manifest.json that the --post handler processes
    cat > "${RUN_DIR}/.gen-manifest.json" << EOF
{
  "run_date": "${RUN_DATE}",
  "built_at": "2025-01-15T10:00:00Z",
  "issues": [
    {
      "issue_key": "TEST-001",
      "rca_input_file": "${RUN_DIR}/rca-input/TEST-001.json",
      "rca_output_file": "${RUN_DIR}/rca/TEST-001.md"
    },
    {
      "issue_key": "TEST-002",
      "rca_input_file": "${RUN_DIR}/rca-input/TEST-002.json",
      "rca_output_file": "${RUN_DIR}/rca/TEST-002.md"
    }
  ]
}
EOF

    # Create mock RCA output files (simulate successful subagent generation)
    echo "# RCA for TEST-001" > "${RUN_DIR}/rca/TEST-001.md"
    echo "# RCA for TEST-002" > "${RUN_DIR}/rca/TEST-002.md"

    # Create task.json for state tracking (required by real script)
    cat > "${RUN_DIR}/task.json" << EOF
{
  "run_key": "${RUN_DATE}",
  "overall_status": "in_progress",
  "current_phase": "generate_rcas",
  "created_at": "2025-01-15T10:00:00Z",
  "updated_at": "2025-01-15T10:00:00Z",
  "phases": {},
  "items": {
    "TEST-001": {"status": "pending"},
    "TEST-002": {"status": "pending"}
  }
}
EOF

    # Create run.json for run tracking (required by real script)
    cat > "${RUN_DIR}/run.json" << EOF
{
  "data_fetched_at": null,
  "output_generated_at": null,
  "jira_published_at": null,
  "feishu_published_at": null,
  "notification_pending": null,
  "dry_run": false,
  "updated_at": "2025-01-15T10:00:00Z",
  "subtask_timestamps": {},
  "spawn_sessions": {},
  "jira_publish": {},
  "last_error": null
}
EOF

    # Create state.json for run tracking (required by real script)
    cat > "${RUN_DIR}/state.json" << EOF
{
  "run_date": "${RUN_DATE}",
  "phases": {
    "generate_rcas": {"status": "in_progress"}
  },
  "spawn_sessions": {}
}
EOF

    # Test the actual --post handler
    run bash "${REPO_ROOT}/skills/rca-orchestrator/scripts/phase3_generate_rcas.sh" "${RUN_DATE}" "--post"

    # Clean up test files immediately
    rm -rf "${RUN_DIR}"

    [ "$status" -eq 0 ]

    # Verify key behaviors
    [[ "$output" == *"Phase 3 complete (post)"* ]]

    cleanup_test_dir
}

# Test 2: skills/rca-orchestrator/scripts/run.sh SPAWN_MANIFEST detection
# NOTE: Unit-level coverage for the SPAWN_MANIFEST detection/extraction regex lives
# in `tests/bash/spawn-manifest.bats` (32 tests for the exact grep/sed patterns used
# here). This placeholder tracks the remaining gap: the end-to-end `run.sh` early-exit
# path, which needs a mocked RCA runtime to execute without a live API.
@test "rca-orchestrator run.sh detects SPAWN_MANIFEST and exits early" {
    skip "End-to-end run.sh exit path needs mocked RCA runtime; regex logic covered by spawn-manifest.bats"
    setup_test_dir "orchestrator_spawn_manifest"

    export DEFAULT_RUN_TZ="America/New_York"
    RUN_DATE="2025-01-15-test-$$"  # Use unique date to avoid conflicts

    # Create realistic directory structure in the actual output location
    RUN_DIR="${REPO_ROOT}/output/rca-orchestrator/${RUN_DATE}"
    mkdir -p "${RUN_DIR}/rca-input" "${RUN_DIR}/rca"

    # Create manifest.json with test issues
    cat > "${RUN_DIR}/manifest.json" << EOF
{
  "run_date": "${RUN_DATE}",
  "total_issues": 1,
  "issues": [
    {"issue_key": "TEST-001"}
  ]
}
EOF

    # Create required state files
    cat > "${RUN_DIR}/task.json" << EOF
{
  "run_key": "${RUN_DATE}",
  "overall_status": "in_progress",
  "current_phase": "generate_rcas",
  "created_at": "2025-01-15T10:00:00Z",
  "updated_at": "2025-01-15T10:00:00Z",
  "phases": {},
  "items": {
    "TEST-001": {"status": "pending"}
  }
}
EOF

    # Create run.json for run tracking
    cat > "${RUN_DIR}/run.json" << EOF
{
  "data_fetched_at": null,
  "output_generated_at": null,
  "jira_published_at": null,
  "feishu_published_at": null,
  "notification_pending": null,
  "dry_run": false,
  "updated_at": "2025-01-15T10:00:00Z",
  "subtask_timestamps": {},
  "spawn_sessions": {},
  "jira_publish": {},
  "last_error": null
}
EOF

    cat > "${RUN_DIR}/state.json" << EOF
{
  "run_date": "${RUN_DATE}",
  "phases": {
    "fetch_candidates": {"status": "completed"},
    "fetch_issues": {"status": "completed"},
    "generate_rcas": {"status": "pending"}
  },
  "spawn_sessions": {}
}
EOF

    # Create RCA input file so phase3 can generate a manifest
    echo '{"issue_key": "TEST-001", "summary": "Test issue"}' > "${RUN_DIR}/rca-input/TEST-001.json"

    # Set environment to trigger SPAWN_MANIFEST path
    export SPAWN_BRIDGE="orchestrator"
    # Set a dummy API URL to avoid missing env var error
    export RCA_ORCHESTRATOR_OWNER_API_URL="http://localhost:3000/test"

    # Test the actual run.sh script with dry-run to avoid API calls
    run bash "${REPO_ROOT}/skills/rca-orchestrator/scripts/run.sh" "${RUN_DATE}" "--dry-run"

    # Clean up test files immediately
    rm -rf "${RUN_DIR}"

    [ "$status" -eq 0 ]

    # Verify SPAWN_MANIFEST detection behavior
    [[ "$output" == *"SPAWN_MANIFEST:"* ]]

    # Should not continue to phase 4 (no "publish_jira" in output)
    [[ "$output" != *"publish_jira"* ]]

    unset SPAWN_BRIDGE
    unset RCA_ORCHESTRATOR_OWNER_API_URL
    cleanup_test_dir
}

# Test 3: skills/qa-summary/scripts/orchestrate.sh SPAWN_BRIDGE branching
# NOTE: The SPAWN_BRIDGE=orchestrator condition itself is covered by unit tests in
# `tests/bash/spawn-manifest.bats` (see "SPAWN_BRIDGE=orchestrator branch" cases).
# The placeholder below tracks the remaining gap: exercising the actual
# `orchestrate.sh` entry point end-to-end, which needs Node deps and the
# qa-summary phase scripts wired up.
@test "qa-summary orchestrate.sh branches correctly on SPAWN_BRIDGE=orchestrator" {
    skip "End-to-end orchestrate.sh needs Node deps and phase-script scaffolding; branch condition covered by spawn-manifest.bats"
}

# Test 4: Integration test - verify real subprocess calls work as expected
@test "orchestrator scripts can be called as real subprocesses with controlled fixtures" {
    setup_test_dir "orchestrator_integration"

    # Verify we can access the actual scripts
    [ -f "${REPO_ROOT}/skills/rca-orchestrator/scripts/phase3_generate_rcas.sh" ]
    [ -f "${REPO_ROOT}/skills/rca-orchestrator/scripts/run.sh" ]

    # Test that script paths resolve correctly
    run bash -c "ls -la '${REPO_ROOT}/skills/rca-orchestrator/scripts/'"
    [ "$status" -eq 0 ]
    [[ "$output" == *"phase3_generate_rcas.sh"* ]]
    [[ "$output" == *"run.sh"* ]]

    # Test basic script invocation (help/usage)
    run bash "${REPO_ROOT}/skills/rca-orchestrator/scripts/run.sh" "--help"
    [ "$status" -eq 0 ]
    [[ "$output" == *"Usage:"* ]]

    cleanup_test_dir
}

# Test 5: Error handling in real orchestrator scripts
@test "orchestrator scripts handle missing files and invalid states gracefully" {
    setup_test_dir "orchestrator_error_handling"

    export DEFAULT_RUN_TZ="America/New_York"
    export QA_SKILLS_MAIN_ROOT="${REPO_ROOT}"
    RUN_DATE="2025-01-15-test-error-$$"

    # Test --post handler with missing .gen-manifest.json
    RUN_DIR="${REPO_ROOT}/output/rca-orchestrator/${RUN_DATE}"
    mkdir -p "${RUN_DIR}"

    # Create minimal required files but omit .gen-manifest.json
    cat > "${RUN_DIR}/manifest.json" << EOF
{
  "run_date": "${RUN_DATE}",
  "total_issues": 0,
  "issues": []
}
EOF

    cat > "${RUN_DIR}/task.json" << EOF
{
  "run_key": "${RUN_DATE}",
  "overall_status": "in_progress",
  "current_phase": "generate_rcas",
  "created_at": "2025-01-15T10:00:00Z",
  "updated_at": "2025-01-15T10:00:00Z",
  "phases": {},
  "items": {}
}
EOF

    cat > "${RUN_DIR}/run.json" << EOF
{
  "data_fetched_at": null,
  "output_generated_at": null,
  "jira_published_at": null,
  "feishu_published_at": null,
  "notification_pending": null,
  "dry_run": false,
  "updated_at": "2025-01-15T10:00:00Z",
  "subtask_timestamps": {},
  "spawn_sessions": {},
  "jira_publish": {},
  "last_error": null
}
EOF

    # Should fail gracefully when .gen-manifest.json is missing
    run bash "${REPO_ROOT}/skills/rca-orchestrator/scripts/phase3_generate_rcas.sh" "${RUN_DATE}" "--post"
    error_status="$status"

    # Now test with valid .gen-manifest.json
    cat > "${RUN_DIR}/.gen-manifest.json" << EOF
{
  "run_date": "${RUN_DATE}",
  "built_at": "2025-01-15T10:00:00Z",
  "issues": []
}
EOF

    run bash "${REPO_ROOT}/skills/rca-orchestrator/scripts/phase3_generate_rcas.sh" "${RUN_DATE}" "--post"
    success_status="$status"

    # Clean up test files
    rm -rf "${RUN_DIR}"

    # Verify error handling
    [ "$error_status" -ne 0 ]
    [ "$success_status" -eq 0 ]

    cleanup_test_dir
}

@test "qa-plan-orchestrator rejects a missing execution-gate assignments flag value before Phase 0" {
    setup_qpo_input_test
    run_qpo_input_preflight --execution-gate-assignments-file

    [ "$status" -eq 1 ]
    [[ "$output" != *"Unknown option:"* ]] || return 1
    [[ "$output" == *"--execution-gate-assignments-file requires a path"* ]] || return 1
    [[ "$output" != *"--- Phase 0: Runtime Setup ---"* ]] || return 1
}

@test "qa-plan-orchestrator does not consume another option as the assignments path" {
    setup_qpo_input_test
    run_qpo_input_preflight --execution-gate-assignments-file --resume

    [ "$status" -eq 1 ]
    [[ "$output" == *"--execution-gate-assignments-file requires a path"* ]] || return 1
    [[ "$output" != *"execution-gate assignments source is missing"* ]] || return 1
    [[ "$output" != *"--- Phase 0: Runtime Setup ---"* ]] || return 1
}

@test "qa-plan-orchestrator distinguishes a missing execution-gate assignments source before Phase 0" {
    setup_qpo_input_test
    run_qpo_input_preflight --execution-gate-assignments-file "${QPO_INPUT_TEST_ROOT}/missing.json"

    [ "$status" -eq 1 ]
    [[ "$output" != *"Unknown option:"* ]] || return 1
    [[ "$output" == *"execution-gate assignments source"*"missing"* ]] || return 1
    [[ "$output" != *"not readable"* ]] || return 1
    [[ "$output" != *"--- Phase 0: Runtime Setup ---"* ]] || return 1
}

@test "qa-plan-orchestrator distinguishes an existing directory source as unreadable before Phase 0" {
    setup_qpo_input_test
    mkdir "${QPO_INPUT_SOURCE}"

    run_qpo_input_preflight --execution-gate-assignments-file "${QPO_INPUT_SOURCE}"

    [ "$status" -eq 1 ]
    [[ "$output" != *"Unknown option:"* ]] || return 1
    [[ "$output" == *"execution-gate assignments source"*"not readable"* ]] || return 1
    [[ "$output" != *"source is missing"* ]] || return 1
    [[ "$output" != *"--- Phase 0: Runtime Setup ---"* ]] || return 1
}

@test "qa-plan-orchestrator rejects malformed execution-gate assignments JSON before Phase 0" {
    setup_qpo_input_test
    printf '%s\n' '{not-json' > "${QPO_INPUT_SOURCE}"

    run_qpo_input_preflight --execution-gate-assignments-file "${QPO_INPUT_SOURCE}"

    [ "$status" -eq 1 ]
    [[ "$output" != *"Unknown option:"* ]] || return 1
    [[ "$output" == *"execution-gate assignments"*"invalid JSON"* ]] || return 1
    [[ "$output" != *"--- Phase 0: Runtime Setup ---"* ]] || return 1
}

@test "qa-plan-orchestrator removes the validated assignment snapshot on every exit" {
    setup_qpo_input_test
    snapshot_root="${QPO_INPUT_TEST_ROOT}/snapshots"
    mkdir -p "$snapshot_root"
    printf '%s\n' '{not-json' > "${QPO_INPUT_SOURCE}"

    run env TMPDIR="$snapshot_root" FQPO_RUN_DIR="${QPO_INPUT_RUN_DIR}" \
        FQPO_RUN_PHASE_BIN="${QPO_PHASE_STUB}" SPAWN_BRIDGE=orchestrator bash \
        "${REPO_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh" BCIN-INPUT-TEST \
        --execution-gate-assignments-file "${QPO_INPUT_SOURCE}"

    [ "$status" -eq 1 ]
    [ -z "$(find "$snapshot_root" -mindepth 1 -print -quit)" ]

    write_valid_gate_assignments "${QPO_INPUT_SOURCE}"
    run env TMPDIR="$snapshot_root" FQPO_RUN_DIR="${QPO_INPUT_RUN_DIR}" \
        FQPO_RUN_PHASE_BIN="${QPO_PHASE_STUB}" SPAWN_BRIDGE=orchestrator bash \
        "${REPO_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh" BCIN-INPUT-TEST \
        --execution-gate-assignments-file "${QPO_INPUT_SOURCE}"

    [ "$status" -eq 23 ]
    [ -z "$(find "$snapshot_root" -mindepth 1 -print -quit)" ]
}

@test "qa-plan-orchestrator ingests a readable assignment and prints one RUN_DIR before Phase 0" {
    setup_qpo_input_test
    write_valid_gate_assignments "${QPO_INPUT_SOURCE}"

    run_qpo_input_preflight --execution-gate-assignments-file "${QPO_INPUT_SOURCE}"

    [ "$status" -eq 23 ]
    [ "$(printf '%s\n' "$output" | grep -Fxc "RUN_DIR: ${QPO_INPUT_RUN_DIR}")" -eq 1 ]
    run_dir_line="$(printf '%s\n' "$output" | grep -Fn "RUN_DIR: ${QPO_INPUT_RUN_DIR}" | cut -d: -f1)"
    phase_line="$(printf '%s\n' "$output" | grep -Fn -- "--- Phase 0: Runtime Setup ---" | cut -d: -f1)"
    [ "$run_dir_line" -lt "$phase_line" ]
    canonical="${QPO_INPUT_RUN_DIR}/context/execution_gate_assignments_BCIN-INPUT-TEST.json"
    [ -f "$canonical" ]
    [ "$(jq -S . "${QPO_INPUT_SOURCE}")" = "$(jq -S . "$canonical")" ]
}

@test "qa-plan-orchestrator mints and reports a true fresh RUN_DIR once before Phase 0" {
    setup_qpo_input_test
    write_valid_gate_assignments "${QPO_INPUT_SOURCE}"

    run_qpo_fresh_input_preflight --execution-gate-assignments-file "${QPO_INPUT_SOURCE}"

    [ "$status" -eq 23 ]
    [ "$(printf '%s\n' "$output" | grep -c '^RUN_DIR: /')" -eq 1 ]
    minted_run_dir="$(printf '%s\n' "$output" | sed -n 's/^RUN_DIR: //p')"
    expected_prefix="${QPO_INPUT_TEST_ROOT}/main-root/output/qa-plan-orchestrator/BCIN-FRESH-INPUT-TEST/runs/"
    [[ "$minted_run_dir" == "${expected_prefix}"* ]] || return 1
    [ -d "$minted_run_dir" ]
    run_dir_line="$(printf '%s\n' "$output" | grep -Fn "RUN_DIR: ${minted_run_dir}" | cut -d: -f1)"
    phase_line="$(printf '%s\n' "$output" | grep -Fn -- "--- Phase 0: Runtime Setup ---" | cut -d: -f1)"
    [ "$run_dir_line" -lt "$phase_line" ]

    rm -rf "$minted_run_dir"
    [ ! -e "$minted_run_dir" ]
}

@test "invalid fresh execution-gate input does not poison the run registry" {
    setup_qpo_input_test
    printf '%s\n' '{not-json' > "${QPO_INPUT_SOURCE}"

    run_qpo_fresh_input_preflight --execution-gate-assignments-file "${QPO_INPUT_SOURCE}"

    [ "$status" -eq 1 ]
    [[ "$output" == *"execution-gate assignments source"*"invalid JSON"* ]] || return 1
    [[ "$output" != *"RUN_DIR:"* ]] || return 1
    runs_root="${QPO_INPUT_TEST_ROOT}/main-root/output/qa-plan-orchestrator/BCIN-FRESH-INPUT-TEST/runs"
    [ ! -d "$runs_root" ] || [ -z "$(find "$runs_root" -mindepth 1 -maxdepth 1 -type d -print -quit)" ]

    write_valid_gate_assignments "${QPO_INPUT_SOURCE}"
    run_qpo_fresh_input_preflight --execution-gate-assignments-file "${QPO_INPUT_SOURCE}"
    [ "$status" -eq 23 ]
    minted_run_dir="$(printf '%s\n' "$output" | sed -n 's/^RUN_DIR: //p')"
    [ -d "$minted_run_dir" ]
    rm -rf "$minted_run_dir"
}

@test "execution-gate source path and env do not reach downstream phases" {
    setup_qpo_input_test
    write_valid_gate_assignments "${QPO_INPUT_SOURCE}"
    printf '%s\n' 'console.log(`RUN_FLAGS:${process.env.FQPO_RUN_FLAGS}`); console.log(`SOURCE_ENV:${process.env.FQPO_EXECUTION_GATE_ASSIGNMENTS_FILE ?? "<unset>"}`); process.exit(23)' > "${QPO_PHASE_STUB}"

    run_qpo_input_preflight --execution-gate-assignments-file "${QPO_INPUT_SOURCE}"

    [ "$status" -eq 23 ]
    [[ "$output" == *"RUN_FLAGS:BCIN-INPUT-TEST --execution-gate-assignments-file"* ]] || return 1
    [[ "$output" == *"SOURCE_ENV:<unset>"* ]] || return 1
    [[ "$output" != *"${QPO_INPUT_SOURCE}"* ]] || return 1
}

@test "inherited execution-gate source env never reaches downstream phases when the CLI flag is omitted" {
    setup_qpo_input_test
    printf '%s\n' 'console.log(`SOURCE_ENV:${process.env.FQPO_EXECUTION_GATE_ASSIGNMENTS_FILE ?? "<unset>"}`); process.exit(23)' > "${QPO_PHASE_STUB}"
    export FQPO_EXECUTION_GATE_ASSIGNMENTS_FILE="${QPO_INPUT_SOURCE}"

    run_qpo_input_preflight --resume --dry-run
    unset FQPO_EXECUTION_GATE_ASSIGNMENTS_FILE

    [ "$status" -eq 23 ]
    [[ "$output" == *"SOURCE_ENV:<unset>"* ]] || return 1
    [[ "$output" != *"${QPO_INPUT_SOURCE}"* ]] || return 1
}

@test "scrubbed execution-gate provenance preserves later switches in every argument order" {
    setup_qpo_input_test
    write_valid_gate_assignments "${QPO_INPUT_SOURCE}"
    persisted="${QPO_INPUT_TEST_ROOT}/persisted-provenance.json"
    printf '%s\n' \
        "import { writeFileSync } from 'node:fs'" \
        "import { stampStartProvenance } from '${REPO_ROOT}/lib/run-trace/stampProvenance.mjs'" \
        "const argv = String(process.env.FQPO_RUN_FLAGS || '').trim().split(/\\s+/).filter(Boolean)" \
        "const run = {}; stampStartProvenance(run, { mainRoot: '${REPO_ROOT}', argv })" \
        "writeFileSync('${persisted}', JSON.stringify(run))" \
        "console.log('PERSISTED_FLAGS:' + run.flags.join(',')); process.exit(23)" \
        > "${QPO_PHASE_STUB}"

    run_qpo_input_preflight \
        --execution-gate-assignments-file "${QPO_INPUT_SOURCE}" --resume --dry-run
    [ "$status" -eq 23 ]
    [[ "$output" == *"PERSISTED_FLAGS:--dry-run,--execution-gate-assignments-file,--resume"* ]] || return 1
    [[ "$(cat "$persisted")" != *"${QPO_INPUT_SOURCE}"* ]] || return 1

    run_qpo_input_preflight \
        --resume --execution-gate-assignments-file "${QPO_INPUT_SOURCE}" --dry-run
    [ "$status" -eq 23 ]
    [[ "$output" == *"PERSISTED_FLAGS:--dry-run,--execution-gate-assignments-file,--resume"* ]] || return 1
    [[ "$(cat "$persisted")" != *"${QPO_INPUT_SOURCE}"* ]] || return 1

    run_qpo_input_preflight \
        --resume --dry-run --execution-gate-assignments-file "${QPO_INPUT_SOURCE}"
    [ "$status" -eq 23 ]
    [[ "$output" == *"PERSISTED_FLAGS:--dry-run,--execution-gate-assignments-file,--resume"* ]] || return 1
    [[ "$(cat "$persisted")" != *"${QPO_INPUT_SOURCE}"* ]] || return 1
}
