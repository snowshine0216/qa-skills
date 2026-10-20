import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from 'vitest'
import { loadState, saveState } from '../../../lib/run-context/workflowState.mjs'
import { STAGE_HANDLERS } from '../../../lib/pipeline/stageDispatch.mjs'
import { isSpawnSignal } from '../../../lib/pipeline/spawnSignal.mjs'
import { runContinueCli } from '../../../lib/continuation/continuationCli.mjs'
import { updateObjectsManifest } from '../../../lib/object-provisioning/objectsRepository.mjs'
import { CLONE, ENVS, FEATURE, UNIT_01, UNIT_02, advertiseCloneCoverage, injectBegin, seedCompletedV2Run } from './seedCompletedV2Run.mjs'
import { fillPlannerWave } from './fillPlannerWave.mjs'
import { fillPassingReviews, fillApproval, commitPassingExecution } from './proseLifecycle.mjs'

const spawnManifest = (error) => JSON.parse(readFileSync(error.manifestPath, 'utf8'))
const sessions = {
  authenticateObjectSessions: async () => [], closeObjectSessions: async () => [],
  closeObjectSessionBeforeRetry: async () => ({ ok: true, gone: true }),
  spawnFinalize: () => ({ status: 0 }),
}
const unexpected = async () => { throw new Error('unexpected spawn') }

function stageDriver(runDir, sessionOwnerDir) {
  const load = () => loadState(runDir, { runId: FEATURE, qaPlanPath: '', envs: ENVS, flags: {} })
  async function invoke(stage) {
    try {
      const result = await STAGE_HANDLERS[stage](await load(), { runDir, ...sessions, sessionOwnerDir })
      await saveState(result)
      return { state: result }
    } catch (error) {
      if (!isSpawnSignal(error)) throw error
      return { spawn: error }
    }
  }
  async function settle(stage, onSpawn = unexpected) {
    for (let round = 0; round < 8; round += 1) {
      const result = await invoke(stage)
      if (!result.spawn) return result.state
      await onSpawn(result.spawn)
    }
    throw new Error(`${stage} did not settle`)
  }
  return { load, settle }
}

export async function prepareContinuationApproval(tmpRoot) {
  const { runDir } = await seedCompletedV2Run(join(tmpRoot, 'output/qa-browser-test', FEATURE))
  const sessionOwnerDir = join(tmpRoot, 'session-owner')
  const { load, settle } = stageDriver(runDir, sessionOwnerDir)
  const execute = (unitId) => settle('execution', async (error) => {
    const ids = spawnManifest(error).requests.map((r) => r.scenario_id ?? r.dispatch.env.QA_BROWSER_UNIT_ID)
    expect(ids).toEqual([unitId])
    await commitPassingExecution(runDir, error, sessionOwnerDir)
  })
  await settle('test_objects_manifest')
  await advertiseCloneCoverage(runDir)
  const planning = await load()
  await saveState({ ...planning, task: { ...planning.task, flags: { ...planning.task.flags, skip_confirm: false } } })
  await settle('test_plan', (error) => fillPlannerWave(runDir, spawnManifest(error)))
  await settle('review', (error) => fillPassingReviews(runDir, spawnManifest(error)))
  await settle('user_plan_approval', (error) => fillApproval(runDir, spawnManifest(error)))
  await settle('object_creation')
  await execute(UNIT_01)
  await settle('knowledge_save')
  await settle('final_report', async () => writeFileSync(join(runDir, 'final_report.md'), '# Segment 1\n'))
  writeFileSync(join(runDir, 'reverification_report.md'), '# Segment 1 reverification\n')
  await runContinueCli({ runDir, scenarioFilter: UNIT_02, beginStrategyTestRun: injectBegin })
  expect(process.exitCode ?? 0).toBe(0)
  return { runDir, execute: () => execute(UNIT_02), provision: () => settle('object_creation', async (error) => {
    const manifest = spawnManifest(error)
    expect(manifest.pending_strategy_objects.map((entry) => entry.name)).toEqual([CLONE])
    await changeObject(runDir, CLONE, { status: 'created', created: true, object_id: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' })
  }) }
}

export function changeObject(runDir, name, fields) {
  return updateObjectsManifest(runDir, (aggregate) => ({ ...aggregate,
    strategy_objects: aggregate.strategy_objects.map((entry) => entry.name === name ? { ...entry, ...fields } : entry),
  }))
}
