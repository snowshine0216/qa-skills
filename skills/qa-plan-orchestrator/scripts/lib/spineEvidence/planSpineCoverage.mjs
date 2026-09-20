import { executionScenariosFromPlan } from '../execution/executionPlanProjection.mjs'
import { validateSpineCoverage } from '../spine/spineCoverageValidator.mjs'

function mappingTitleFailures(mapping, scenarios) {
  const titles = new Set(scenarios.map((row) => row.title))
  return Object.entries(mapping ?? {}).flatMap(([id, title]) => titles.has(title) ? [] : [`spine mapping ${id} names missing scenario "${title}"`])
}

function scenarioHasSurface(scenario, surfaces) {
  const exact = new Set(surfaces ?? [])
  return (scenario.matrix ?? []).some((row) => exact.has(`${row.surface}/${row.mode}`))
}

function obligationRows({ obligationLedger, bindings, mapping, scenarios }) {
  const byBinding = new Map((bindings?.bindings ?? []).map((row) => [row.obligation_id, row]))
  const byTitle = new Map(scenarios.map((row) => [row.title, row]))
  return (obligationLedger?.obligations ?? []).map((obligation) => {
    const binding = byBinding.get(obligation.obligation_id)
    if (!binding) return { id: obligation.obligation_id, status: 'fail', reason: 'missing binding' }
    if (binding.disposition === 'excluded') return { id: obligation.obligation_id, status: 'pass', reason: binding.disposition }
    if (binding.disposition === 'equivalent') {
      const represented = byBinding.get(binding.equivalent_to)
      if (!represented || represented.disposition !== 'represented' || !binding.reason || !(binding.evidence_refs ?? []).length) {
        return { id: obligation.obligation_id, status: 'fail', reason: 'equivalence lacks evidence-backed represented target' }
      }
      const ids = (represented.targets ?? []).map((target) => target.interaction_id ?? `${target.dimension_id}:${target.value}`)
      const candidates = ids.map((id) => byTitle.get(mapping?.[id])).filter(Boolean)
      if (!candidates.length) return { id: obligation.obligation_id, status: 'fail', reason: 'equivalent target has no live scenario' }
      const journey = obligation.required_client_journey
      if (journey?.status === 'required' && !candidates.some((scenario) => scenarioHasSurface(scenario, journey.surfaces))) {
        return { id: obligation.obligation_id, status: 'fail', reason: 'required client journey has no applicable equivalent scenario' }
      }
      return { id: obligation.obligation_id, status: 'pass', reason: 'equivalent' }
    }
    if (binding.disposition !== 'represented') return { id: obligation.obligation_id, status: 'fail', reason: binding.disposition }
    const targetIds = (binding.targets ?? []).map((target) => target.interaction_id ?? `${target.dimension_id}:${target.value}`)
    const candidates = targetIds.map((id) => byTitle.get(mapping?.[id])).filter(Boolean)
    if (candidates.length === 0) return { id: obligation.obligation_id, status: 'fail', reason: `no live scenario for ${targetIds.join(', ')}` }
    const journey = obligation.required_client_journey
    if (journey?.status === 'required' && !candidates.some((scenario) => scenarioHasSurface(scenario, journey.surfaces))) {
      return { id: obligation.obligation_id, status: 'fail', reason: 'required client journey has no applicable scenario' }
    }
    return { id: obligation.obligation_id, status: 'pass', reason: 'represented' }
  })
}

export function validatePlanSpineCoverage({ planText, spine, mapping, obligationLedger, bindings, receipt }) {
  const scenarios = executionScenariosFromPlan(String(planText ?? ''))
  const rows = obligationRows({ obligationLedger, bindings, mapping, scenarios })
  const failures = [
    ...(receipt?.status === 'accepted' ? [] : ['strict plan requires an accepted spine receipt']),
    ...mappingTitleFailures(mapping, scenarios),
    ...validateSpineCoverage(spine, scenarios, mapping).failures,
    ...rows.filter((row) => row.status === 'fail').map((row) => `obligation ${row.id}: ${row.reason}`),
  ]
  return { status: failures.length ? 'fail' : 'pass', failures, rows }
}
