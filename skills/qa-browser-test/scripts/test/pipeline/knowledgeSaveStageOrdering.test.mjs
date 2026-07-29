// Characterization: the guard order inside pipeline/knowledgeSaveStage.mjs's
// runKnowledgeSave, and the outcomes no other suite constructs the state for.
//
// Written BEFORE that function was decomposed and confirmed green against the
// pre-decomposition 52-line function, so it is evidence about behavior rather than a
// description of the post-split shape.
//
// runStageKnowledgeSave.test.mjs covers three subprocess paths — completed, idempotent
// resume, and a failing finalize. What it does NOT construct is either short-circuit,
// the Phase 1c "captured no durable knowledge" skip, or the reason truncation. Every
// case here returns before `spawnSync`, so none of them shells out.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runKnowledgeSave } from '../../lib/pipeline/knowledgeSaveStage.mjs'
import { defaultTask, saveState } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

let runDir
beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ks-order-')) })
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

/** State on disk, so the handler's finishStageWithEvent can persist through it. */
async function makeState({ status = 'pending', strategyTestRunDir = null } = {}) {
  const base = defaultTask('KS-ORD', '/p.md', null, {})
  const task = {
    ...base,
    stages: { ...base.stages, knowledge_save: { ...base.stages.knowledge_save, status } },
  }
  const run = { ...defaultRun('KS-ORD'), strategy_test_run_dir: strategyTestRunDir }
  const state = { taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), task, run }
  await saveState(state)
  return state
}

// runKnowledgeSave does NOT persist: it returns the new task/run and its CALLER
// (stageDispatch, via runStageTraced) is what saves. So every assertion below reads the
// RETURNED state — task.json on disk stays 'pending' throughout, which is correct.
const savedStage = (result) => result.task.stages.knowledge_save

/** A strategy-test run dir that has ALREADY been finalized: cost_report.json present,
 *  and deliberately NOT active — that is what a finalized run looks like. */
function finalizedStRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'ks-st-final-'))
  writeFileSync(join(dir, 'cost_report.json'), JSON.stringify({ total: 0 }))
  return dir
}

describe('runKnowledgeSave — guard order (characterization)', () => {
  // K1/K2: BOTH terminal statuses short-circuit, returning the identical state. `skipped`
  // matters as much as `completed` here: this stage skips on any binding problem, and a
  // re-entry must not retry it into a second skip event.
  it.each(['completed', 'skipped'])('K1: a %s stage returns the identical state', async (status) => {
    const state = await makeState({ status })
    expect(await runKnowledgeSave(state, { runDir })).toBe(state)
  })

  // K3: the idempotent finalize check runs BEFORE the Phase 1c usability assert. The
  // module comment states this is load-bearing, and the discriminating state is exactly
  // a finalized binding: it carries cost_report.json but is no longer `active`, so
  // asserting usability first would turn every legitimate resume into a skip.
  it('K3: a finalized-but-inactive binding completes, it does not skip', async () => {
    const state = await makeState({ strategyTestRunDir: finalizedStRunDir() })

    const result = await runKnowledgeSave(state, { runDir })

    expect(savedStage(result).status).toBe('completed')
  })

  // K4: Phase 1c (BCIN-8194) — an unusable binding is LOUD. It is recorded in task.json
  // with a real reason rather than being a silent no-op, which is how a whole run's
  // findings were once lost. A run.json with no binding at all is the simplest unusable
  // case.
  it('K4: an absent binding skips with a recorded reason, not silently', async () => {
    const state = await makeState({ strategyTestRunDir: null })

    const result = await runKnowledgeSave(state, { runDir })

    expect(savedStage(result).status).toBe('skipped')
    const reason = savedStage(result).skipped_reason
    expect(reason).toBeTruthy()
    expect(reason.length).toBeLessThanOrEqual(300)
    // First line only — the assert's message is multi-line and the rest is remediation
    // detail that belongs on stderr, not in task.json.
    expect(reason).not.toContain('\n')
  })

  // K5: a binding pointing at a directory that does not exist is unusable for a
  // different reason than an absent one, and must still be reported rather than crash.
  it('K5: a binding pointing nowhere skips with a recorded reason', async () => {
    const state = await makeState({ strategyTestRunDir: join(tmpdir(), 'ks-does-not-exist-xyz') })

    const result = await runKnowledgeSave(state, { runDir })

    expect(savedStage(result).status).toBe('skipped')
    expect(savedStage(result).skipped_reason).toBeTruthy()
  })
})
