import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { attemptScratchDir } from './unitContainer.mjs'

export async function readScenarioCommitDeclarations({ runDir, kind, unitId, generation }) {
  if (kind !== 'scenario') return { normalization: null, authoritative: null }
  const dispatched = await readJson(
    join(attemptScratchDir(runDir, kind, unitId, generation), 'dispatched_scenario.json'),
    null,
  )
  if (dispatched?.id === unitId) {
    return { normalization: dispatched, authoritative: dispatched }
  }
  const task = await readJson(join(runDir, 'task.json'), null)
  return {
    normalization: task?.scenarios?.find((scenario) => scenario?.id === unitId) ?? null,
    authoritative: null,
  }
}
