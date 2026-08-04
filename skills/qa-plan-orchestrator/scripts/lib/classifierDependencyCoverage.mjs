// Pure acceptance checks for the qa-dep-classifier handoff. The execution
// contract joins dependencies by exact authored scenario title, so a manifest
// that drops prefixes such as [AC6] is structurally valid JSON but unusable.
import { executionScenariosFromPlan } from './execution/executionPlanProjection.mjs'
import { parseQaPlan } from '../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'

const trimmed = (value) => String(value ?? '').trim()
const keyOf = (row) => `${trimmed(row?.kind)}:${trimmed(row?.name)}`
const isP01 = (priority) => priority === 'P0' || priority === 'P1'

const groupedByTitle = (rows) => (Array.isArray(rows) ? rows : []).reduce((index, row) => {
  const title = trimmed(row?.scenario)
  return title ? new Map(index).set(title, [...(index.get(title) ?? []), row]) : index
}, new Map())

function dispositionFailures(row, scenario, available) {
  const refs = Array.isArray(row?.prerequisites) ? row.prerequisites : []
  if (row?.status === 'none_required') {
    return refs.length === 0 ? [] : [`${scenario.title}: none_required must not list prerequisites`]
  }
  if (row?.status === 'bound') {
    const unresolved = refs.filter((ref) => !available.has(keyOf(ref))).map(keyOf)
    if (refs.length === 0) return [`${scenario.title}: bound must list at least one typed prerequisite`]
    return unresolved.map((key) => `${scenario.title}: prerequisite ${key} does not resolve exactly`)
  }
  if (row?.status === 'unbound') {
    return isP01(scenario.priority) ? [`${scenario.title}: ${scenario.priority} may not remain unbound`] : []
  }
  return [`${scenario.title}: status must be bound, none_required, or unbound`]
}

export function classifierDependencyCoverageFailures(planText, manifest) {
  const scenarios = executionScenariosFromPlan(planText)
  const expected = new Map(scenarios.map((scenario) => [scenario.title, scenario]))
  const knownTitles = new Set(parseQaPlan(String(planText)).scenarios.map((scenario) => scenario.title))
  const actual = groupedByTitle(manifest?.scenario_dependencies)
  const available = new Set([
    ...(manifest?.strategy_objects ?? []),
    ...(manifest?.environment_prerequisites ?? []),
  ].map(keyOf))
  const missingOrDuplicate = scenarios.flatMap((scenario) => {
    const count = (actual.get(scenario.title) ?? []).length
    return count === 1 ? [] : [`${scenario.title}: expected exactly one disposition, found ${count}`]
  })
  const unexpected = [...actual.keys()]
    .filter((title) => !knownTitles.has(title))
    .map((title) => `${title}: disposition does not match an exact authored scenario title`)
  const invalid = scenarios.flatMap((scenario) => {
    const rows = actual.get(scenario.title) ?? []
    return rows.length === 1 ? dispositionFailures(rows[0], scenario, available) : []
  })
  return [...missingOrDuplicate, ...unexpected, ...invalid]
}
