import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, nowIso } from '../../../../../lib/json-io.mjs'
import { appendObjectStartEvent, appendScenarioStartEvent, appendSpawnEvent } from './eventsLogger.mjs'
import { countFindings, writeFindingsBeforeCache } from './findingsTracker.mjs'
import { objectContainerDir, scenarioContainerDir, unitScreenshotsDir } from './unitContainer.mjs'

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
}
