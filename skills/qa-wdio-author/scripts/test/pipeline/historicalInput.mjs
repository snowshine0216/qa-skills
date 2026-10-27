import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { consumeE2eSuggestions, adaptE2eExtractToRequirements } from '../../lib/inputs/e2eSuggestions.mjs'
import { automationRequirementsPath, e2eSuggestionsExtractPath } from '../../lib/contract/paths.mjs'

/** Seed the already-confirmed historical input boundary used by v1/v2 downstream tests. */
export async function historicalInput(runDir, version = 'wdio-author-contract/v1') {
  const task = await readJson(join(runDir, 'task.json'))
  const { plan_input: _input, ...historical } = task
  await writeJsonAtomic(join(runDir, 'task.json'), historical)
  const run = await readJson(join(runDir, 'run.json'))
  const { plan_input: _runInput, ...originalRun } = run
  await writeJsonAtomic(join(runDir, 'run.json'), { ...originalRun, contract_schema_version: version })
  await rm(join(runDir, 'context', 'plan_source.json'), { force: true })
  const consumed = consumeE2eSuggestions(await readFile(task.qa_plan, 'utf8'))
  if (!consumed.ok) throw new Error('historical fixture requires an E2E extract')
  await writeJsonAtomic(e2eSuggestionsExtractPath(runDir), consumed.extract)
  const adapted = adaptE2eExtractToRequirements(consumed.extract)
  await writeJsonAtomic(automationRequirementsPath(runDir), { requirements: adapted.requirements })
}
