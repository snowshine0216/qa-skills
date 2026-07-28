import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, nowIso } from '../../../../../lib/json-io.mjs'
import { appendObjectStartEvent, appendScenarioStartEvent, appendSpawnEvent } from './eventsLogger.mjs'
import { countFindings, writeFindingsBeforeCache } from './findingsTracker.mjs'
import { objectContainerDir, scenarioContainerDir, unitScreenshotsDir } from './unitContainer.mjs'
import { traceUnitDispatch } from '../trace/unitTrace.mjs'

export async function markUnitDispatched({ runDir, kind, unitId, subagent, manifestPath, attempt }) {
  const containerDir = kind === 'object'
    ? objectContainerDir(runDir, unitId)
    : scenarioContainerDir(runDir, unitId)
  await mkdir(containerDir, { recursive: true })
  await mkdir(unitScreenshotsDir(containerDir), { recursive: true })

  const run = await readJson(join(runDir, 'run.json'), null)
  const stRunDir = run?.strategy_test_run_dir
  if (stRunDir) {
    const before = await countFindings(stRunDir)
    await writeFindingsBeforeCache(containerDir, before)
  }

  const stage = kind === 'object' ? 'object_creation' : 'execution'
  const ts = nowIso()
  if (kind === 'object') {
    await appendObjectStartEvent(runDir, { stage, attempt, object_name: unitId, timestamp: ts })
  } else {
    await appendScenarioStartEvent(runDir, { stage, attempt, scenario_id: unitId, timestamp: ts })
  }
  await appendSpawnEvent(runDir, { stage, attempt, subagent, unit_id: unitId, manifest_path: manifestPath, timestamp: ts })

  // B2's dispatch hook lives HERE and not in dispatchBatch's booking loop,
  // although the plan named that file: this is the one function BOTH dispatch
  // paths go through (batch/dispatchBatch.mjs and
  // unit-commit/runStageSubCommands.mjs), so hooking the caller would have left
  // every serially-dispatched unit untraced. `attempt` here is the unit's
  // GENERATION — the same number events.jsonl books above — which is why it is
  // passed as `generation` and the trace resolves the stage attempt itself.
  await traceUnitDispatch(runDir, { kind, unitId, generation: attempt })
}
