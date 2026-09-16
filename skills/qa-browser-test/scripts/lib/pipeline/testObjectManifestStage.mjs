// Stage 2.7: build the human-reviewable test-object manifest before any
// browser work. Skip writes nothing (outputs are optional). Never writes
// test_objects_decisions.json — defaults stay in the manifest (R5 / XS-1).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { buildTestObjectManifest } from '../object-provisioning/testObjectManifest.mjs'
import { renderTestObjectManifestMd } from '../object-provisioning/testObjectManifestMd.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'

const STAGE = 'test_objects_manifest'
const TERMINAL = new Set(['completed', 'skipped'])

const isTerminal = (status) => TERMINAL.has(status)

export function shouldSkipForDownstreamProgress(task) {
  const stages = task.stages ?? {}
  if (isTerminal(stages.user_plan_approval?.status)) return true
  if (stages.object_creation?.status !== 'pending') return true
  return stages.execution?.status !== 'pending'
}

const finish = async (state, opts, extra) => {
  const { task, run } = await finishStageWithEvent(state.task, state.run, STAGE, {
    runDir: opts.runDir, ...extra,
  })
  return { ...state, task, run }
}

const skipStage = (state, opts, skipped_reason) =>
  finish(state, opts, { status: 'skipped', skipped_reason })

async function readPlanScenarios(runDir) {
  try {
    return parseQaPlan(await readFile(join(runDir, 'context', 'qa_plan_input.md'), 'utf8')).scenarios ?? []
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

async function writeManifestArtifacts(runDir, manifest) {
  await writeJsonAtomic(join(runDir, 'test_objects_manifest.json'), manifest)
  await writeFileAtomic(join(runDir, 'test_objects_manifest.md'), renderTestObjectManifestMd(manifest))
}

export async function runTestObjectManifest(state, opts) {
  if (isTerminal(state.task.stages?.[STAGE]?.status)) return state

  const started = await beginStageWithEvent(state.task, state.run, STAGE, { runDir: opts.runDir })
  const next = { ...state, task: started.task, run: started.run }
  if (shouldSkipForDownstreamProgress(next.task)) {
    return skipStage(next, opts, 'downstream_stage_started')
  }

  const aggregate = await readObjectsManifest(opts.runDir)
  if (aggregate === null) return skipStage(next, opts, 'objects_to_create not found')

  const inventoryManifest = await readJson(join(opts.runDir, 'context', 'inventory_reuse_manifest.json'), null)
  const manifest = buildTestObjectManifest({
    aggregate,
    inventoryManifest,
    scenarios: await readPlanScenarios(opts.runDir),
    runId: next.task.run_id,
    generatedAt: new Date().toISOString(),
  })
  await writeManifestArtifacts(opts.runDir, manifest)
  const { rows, unresolved, mutating } = manifest.summary
  return finish(next, opts, { status: 'completed', stageDetails: { rows, unresolved, mutating } })
}
