// I/O: opt-in fingerprint-gated reuse of a named prior run's frozen Stage 3/4
// artifacts. On match, skip planner spawn and complete test_plan from the copy.

import { existsSync } from 'node:fs'
import { collectPlanReuseContext } from './planReuseCollect.mjs'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { beginStageWithEvent, finishStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { runPlanReuseAttempt } from './planReuseCopy.mjs'
import { projectV3ManifestIntoState } from './testPlanV3Projection.mjs'

async function completeReusedTestPlan(state, opts) {
  const started = await beginStageWithEvent(state.task, state.run, 'test_plan', { runDir: opts.runDir })
  const startedState = { ...state, task: started.task, run: started.run }
  const manifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (manifest?.coverage_contract_version === 3) {
    const projected = await projectV3ManifestIntoState(startedState, manifest, opts)
    await saveState(projected)
    return projected
  }
  const { task, run } = await finishStageWithEvent(
    startedState.task, startedState.run, 'test_plan', { runDir: opts.runDir },
  )
  const completed = { ...startedState, task, run }
  await saveState(completed)
  return completed
}

export async function tryReuseTestPlan(state, opts) {
  if (!opts?.reusePlanFrom) return null
  if (state.task.stages?.test_plan?.status === 'completed') return state
  const destination = await collectPlanReuseContext(opts.runDir)
  const fresh = !existsSync(join(opts.runDir, 'test_progress')) && !existsSync(join(opts.runDir, 'test_progress.md'))
  const requestedPresentationFormat = fresh && destination.payload.coverage_contract_version === 2 ? 'prose-v1' : undefined
  const result = await runPlanReuseAttempt({
    requestedPresentationFormat,
    destRunDir: opts.runDir,
    sourceRunDir: opts.reusePlanFrom,
    flagPresent: true,
  })
  if (result.decision.reuse !== true) return null
  return completeReusedTestPlan(state, opts)
}
