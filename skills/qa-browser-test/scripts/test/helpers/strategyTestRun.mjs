// Test-only: seeds a real, ACTIVE strategy-test run dir on disk so a run.json fixture
// satisfies the Phase 1c stage-boundary binding check — assertStrategyTestRunUsable in
// lib/strategy-test/runBinding.mjs, which now requires strategy_test_run_dir to point at
// a directory that (a) exists, (b) has a readable run_state.json, and (c) has
// status:"active". Without this, a run.json that sets strategy_test_run_dir to a stub
// path (e.g. '/tmp/no-strategy') throws STRATEGY_TEST_RUN_UNUSABLE at the stage boundary.
//
// Mirrors the exact shape written by lib/strategy-test/runStateStore.mjs's
// seedRunState/emptyCheckpoint — read that file before changing this one.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { STATUSES, emptyCheckpoint } from '../../../../../lib/strategy-test/runStateStore.mjs'

export function seedStrategyTestRun(dir, { runId = 'fixture-run', status = STATUSES.ACTIVE } = {}) {
  mkdirSync(dir, { recursive: true })
  const state = {
    run_id: runId,
    status,
    finalize_checkpoint: emptyCheckpoint(),
  }
  writeFileSync(join(dir, 'run_state.json'), JSON.stringify(state, null, 2) + '\n', 'utf8')
  return dir
}
