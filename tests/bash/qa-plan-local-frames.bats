#!/usr/bin/env bats

REPO_ROOT="$(git rev-parse --show-toplevel)"
RUN_SH="${REPO_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh"

@test "qa-plan help documents the provided local frame directory" {
  run bash "${RUN_SH}" --help
  [ "$status" -eq 0 ]
  [[ "$output" == *"--figma-frames-dir <path>"* ]]
}

@test "--figma-frames-dir rejects a missing value at the CLI boundary" {
  run bash "${RUN_SH}" BCIN-8194 --figma-frames-dir
  [ "$status" -eq 1 ]
  [[ "$output" == *"--figma-frames-dir requires a directory"* ]]
}

@test "--figma-frames-dir rejects a non-directory before starting a run" {
  local missing="${BATS_TEST_TMPDIR}/does-not-exist"
  run bash "${RUN_SH}" BCIN-8194 --figma-frames-dir "$missing"
  [ "$status" -eq 1 ]
  [[ "$output" == *"is not a readable directory"* ]]
}
