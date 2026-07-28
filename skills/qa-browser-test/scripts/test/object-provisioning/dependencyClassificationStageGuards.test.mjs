/**
 * The two guards in runDependencyClassification's own body — the completed
 * short-circuit and the in_progress gate — driven IN PROCESS.
 *
 * These exist because the subprocess suites cannot reach them, and a probe pass
 * proved it: deleting either guard left every existing test green. That is the same
 * failure mode #452 found in runFinalReport, where a defence-in-depth call was
 * satisfied by an earlier stage-entry step and its test passed for the wrong reason.
 * Here the cause is different but the lesson is identical — a test that drives the
 * whole stage through runStage.mjs never constructs the state these guards discriminate:
 *
 *   - pipeline/stageResumeGuards.mjs's isCompletedShortCircuit keys off
 *     `isRunCompleted(task)`, the RUN's status. The handler's own guard covers a
 *     different and reachable case: this STAGE is completed while the run continues.
 *   - the in_progress gate only shows itself when a `pending` stage has resume-shaped
 *     artifacts already on disk, which no subprocess fixture sets up.
 *
 * So both are exercised by calling the handler directly.
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { runDependencyClassification } from '../../lib/object-provisioning/dependencyClassificationStage.mjs'
import { classifierStagingOutputPath } from '../../lib/object-provisioning/classifierPromotion.mjs'
import { isSpawnSignal } from '../../lib/pipeline/spawnSignal.mjs'
import { loadState } from '../../lib/run-context/workflowState.mjs'
import { seedStrategyTestRun } from '../helpers/strategyTestRun.mjs'

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'dep-class-guards-'))
  try {
    return await fn(runDir)
  } finally {
    rmSync(runDir, { recursive: true, force: true })
  }
}

// Seeds a run dir and returns the state through loadState — the same shape the
// dispatcher hands every stage handler, including the taskPath/runPath saveState needs.
// Hand-rolling it would omit those and fail for a reason unrelated to the guards.
async function buildState(runDir, stageStatus) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'),
    '# QA Plan\n- Core\n  - Basic\n    - Scenario A <P1>\n      - Do step\n        - Verify result\n')
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ user: 'mstr1' }))

  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'TEST-GUARD', status: 'in_progress', flags: { headless: true }, review_iteration: 0, scenarios: [],
    stages: {
      init: { status: 'completed', started_at: '2026-01-01T00:00:00Z', completed_at: '2026-01-01T00:00:01Z' },
      dependency_classification: { status: stageStatus, started_at: null, completed_at: null },
    },
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'TEST-GUARD', started_at: '2026-01-01T00:00:00Z',
    strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'TEST-GUARD' }),
  }))

  const state = await loadState(runDir, { runId: 'TEST-GUARD' })
  expect(state.task.stages.dependency_classification.status).toBe(stageStatus)
  return state
}

/** Writes a staged classifier output — the artifact the in_progress arm promotes. */
function writeStagedOutput(runDir) {
  const stagingPath = classifierStagingOutputPath(runDir)
  mkdirSync(dirname(stagingPath), { recursive: true })
  writeFileSync(stagingPath, JSON.stringify({
    strategy_objects: [], standalone_files: [{ name: 'd.csv', target_path: 'test-data/d.csv', created: false }],
  }))
  return stagingPath
}

describe('runDependencyClassification — the handler’s own guards', () => {
  it('a completed stage is returned untouched: no dispatch, no events, no manifest', async () => {
    await withRunDir(async (runDir) => {
      const state = await buildState(runDir, 'completed')

      const result = await runDependencyClassification(state, { runDir })

      // The very same object, not a rebuilt equivalent — the guard returns `state`.
      expect(result).toBe(state)
      expect(existsSync(join(runDir, 'spawn_manifest_dep_classifier.json'))).toBe(false)
      expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
    })
  })

  it('a completed stage short-circuits even with staged output waiting to be promoted', async () => {
    await withRunDir(async (runDir) => {
      const state = await buildState(runDir, 'completed')
      const stagingPath = writeStagedOutput(runDir)

      expect(await runDependencyClassification(state, { runDir })).toBe(state)
      // Untouched: the completed guard returns before the in_progress arm's promotion.
      expect(existsSync(stagingPath)).toBe(true)
      expect(existsSync(join(runDir, 'objects_to_create'))).toBe(false)
    })
  })

  it('a pending stage dispatches even when staged output is already on disk', async () => {
    await withRunDir(async (runDir) => {
      const state = await buildState(runDir, 'pending')
      const stagingPath = writeStagedOutput(runDir)

      const err = await runDependencyClassification(state, { runDir }).then(
        (value) => ({ value }), (thrown) => thrown)

      // The resume arm is gated on in_progress, so a pending stage never promotes:
      // it dispatches a fresh classifier instead of completing on someone else's output.
      expect(isSpawnSignal(err)).toBe(true)
      expect(existsSync(stagingPath)).toBe(true)
      expect(existsSync(join(runDir, 'objects_to_create'))).toBe(false)

      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.dependency_classification.status).toBe('in_progress')
    })
  })
})
