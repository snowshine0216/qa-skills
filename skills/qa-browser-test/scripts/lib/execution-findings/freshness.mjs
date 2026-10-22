import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
import { readStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { confinedPath } from './validation.mjs'

const observedSteps = (row) => Number(row.steps_pass ?? 0) > 0 || Number(row.attempt ?? row.generation ?? 0) > 0
  || [...(row.steps ?? []), ...(row.setup_steps ?? []), ...(row.checks ?? [])].some((step) =>
    step.done === true || step.checked === true || /pass|fail|block|running|complete|error/i.test(step.credit_status ?? step.status ?? ''))
export async function freshUnitsForUnavailableStore(runDir, events) {
  try {
    const [task, progress, dispatches, names] = await Promise.all([
      readJson(confinedPath(runDir, 'task.json'), null), readProgressOrNull(runDir),
      readStageDispatches(runDir, 'execution'), readdir(runDir),
    ])
    if (!task || task.stages?.execution?.status !== 'pending' || task.stages.execution.started_at
      || dispatches.length || names.some((name) => /^spawn_manifest_exec.*\.json$/.test(name))
      || existsSync(confinedPath(runDir, 'batches/prepared_batch.json'))) return []
    const parsed = new Map((progress?.parsed?.scenarios ?? []).map((row) => [row.id, row]))
    const candidates = task.scenarios.filter((unit) => unit.status === 'pending' && !observedSteps(unit)
      && !events.some((row) => row.scenario_id === unit.id || row.id === unit.id)
      && (!parsed.has(unit.id) || (parsed.get(unit.id).status === 'pending' && !observedSteps(parsed.get(unit.id)))))
    return (await Promise.all(candidates.map(async (unit) => await preparationOnly(runDir, unit.id) ? unit.id : null))).filter(Boolean)
  } catch { return [] } // Ambiguous legacy or unreadable execution evidence cannot prove freshness.
}

async function preparationOnly(runDir, id) {
  const base = `scenarios/${id}`
  if (!existsSync(confinedPath(runDir, base))) return true
  const shape = [[base, 'attempts'], [`${base}/attempts`, '1'], [`${base}/attempts/1`, 'scratch'],
    [`${base}/attempts/1/scratch`, 'dispatched_scenario.json']]
  for (const [ref, expected] of shape) {
    const names = await readdir(confinedPath(runDir, ref))
    if (names.length !== 1 || names[0] !== expected) return false
  }
  const prepared = await readJson(confinedPath(runDir, `${base}/attempts/1/scratch/dispatched_scenario.json`), null)
  return prepared?.id === id && prepared.status === 'pending' && !observedSteps(prepared)
}
