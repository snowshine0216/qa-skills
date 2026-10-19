import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { hasRequiredLibraryPolicy } from '../environment/libraryExecutionPolicy.mjs'
import { writeLegacyProgress } from '../progress-tracking/progressRepository.mjs'
import { parseTestProgress } from '../progress-tracking/parseTestProgress.mjs'
import { parseQaPlan } from './parseQaPlan.mjs'
import { expandMatrix } from './matrixExpansion.mjs'
import { resolveUnitAccessSlots } from './planAccessSlots.mjs'
import { resolvePlanAccessContext } from './planAccessRuntime.mjs'
import { LIBRARY_ACCESS_HEADING, renderPlanAccess, renderUnitAccess } from './planAccess.mjs'

const UNIT_ACCESS = /<!-- library-unit-access -->\n[\s\S]*?<!-- \/library-unit-access -->\n/g
const SCENARIO_BLOCK = /(?:<!-- sid: scenario-\d+ -->\n)?^### scenario-\d+ —[^\n]*\n[\s\S]*?(?=<!-- sid: scenario-\d+ -->|^### scenario-\d+ —|^## |$(?![\s\S]))/gm

// This projection is for display only; it never creates a coverage contract.
function libraryDisplayUnits(parsedPlan) {
  return parsedPlan.scenarios.filter((scenario) => expandMatrix(scenario).some((unit) =>
    unit.execution === 'browser' && (unit.surface === null || /^Library(?:-|$)/i.test(unit.surface))))
    .map((scenario) => ({ source_scenario_id: scenario.id, kind: 'browser', surface: 'Library' }))
}

function renderScenarioAccess(block, units, planAccess) {
  const clean = block.replace(UNIT_ACCESS, '')
  const scenario = parseTestProgress(clean).scenarios[0]
  const unit = units.find((row) => row.source_scenario_id === scenario?.id)
  if (!unit) return clean
  const setup = `<!-- library-unit-access -->\n**Setup:**\n${renderUnitAccess(unit, planAccess)}<!-- /library-unit-access -->\n`
  const rendered = clean.replace(/(^### scenario-\d+ —[^\n]*\n)/m, (heading) => `${heading}${setup}`)
  return resolveUnitAccessSlots(rendered, unit, planAccess, { legacy: true })
}

export function renderLegacyPlanAccess(text, parsedPlan, planAccess) {
  const units = libraryDisplayUnits(parsedPlan)
  const clean = text.replace(new RegExp(`${LIBRARY_ACCESS_HEADING}\\n[\\s\\S]*?(?=^## |$(?![\\s\\S]))`, 'm'), '')
  const scenarios = clean.replace(SCENARIO_BLOCK, (block) => renderScenarioAccess(block, units, planAccess))
  const table = `${renderPlanAccess(planAccess, { execution_units: units })}\n\n`
  if (!/^## Scenarios\s*$/m.test(scenarios)) throw new Error('PLAN_ACCESS_SCENARIOS_SECTION_MISSING')
  return scenarios.replace(/^## Scenarios\s*$/m, () => `${table}## Scenarios`)
}

// Resume boundary: planner prompts and machine state never receive this context.
export async function insertLegacyPlanAccess(runDir, text) {
  const envInfo = await readJson(join(runDir, 'context', 'environment.json'), {})
  if (!hasRequiredLibraryPolicy(envInfo)) return
  const parsedPlan = parseQaPlan(await readFile(join(runDir, 'context', 'qa_plan_input.md'), 'utf8'))
  const planAccess = resolvePlanAccessContext(envInfo)
  await writeLegacyProgress(runDir, renderLegacyPlanAccess(text, parsedPlan, planAccess))
}
