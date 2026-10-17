import { sameSet, shape, list, text, enumeration } from './spineProjectionSchema.mjs'
import { currentDecisionValue } from './spineProjectionAuthority.mjs'
import { renderTriggerAction } from '../clarification/expectedProjection.mjs'
import { genuineProjectionSteps } from './spineProjectionProof.mjs'

const coordinate = shape({ token: text, mode: enumeration('authoring', 'consumption') })
export const technicalSupportingStepShape = shape({ claim_key: text, trigger_decision_id: text, oracle_decision_id: text, action: text, expected: text, coordinates: list(coordinate, 1) })
const platform = decision => (decision?.coverage_coordinates ?? []).filter(row => row.kind === 'platform').map(({ token, mode }) => ({ token, mode }))
const LOCATIONS = Object.freeze({ 'request-body': 'body', 'request-header': 'headers', 'request-query': 'query', 'host-params': 'params' })

export function validateTechnicalOccupancyDeclaration({ check, row, decisions }) {
  const step = check.supporting_step
  if (!step) return { ok: true, failures: [], checkedSupportingStep: null }
  if (!technicalSupportingStepShape(step)) return { ok: false, failures: ['invalid closed technical supporting-step schema'] }
  const trigger = decisions?.[step.trigger_decision_id]
  const oracle = decisions?.[step.oracle_decision_id]
  const triggerValue = currentDecisionValue(trigger)
  const oracleValue = currentDecisionValue(oracle)
  const failures = []
  if (![trigger, oracle].every(decision => decision?.status === 'accepted' && decision.claim_key === step.claim_key)
    || trigger?.question_id !== step.trigger_decision_id || oracle?.question_id !== step.oracle_decision_id
    || trigger?.implicated_property !== 'trigger_action' || oracle?.implicated_property !== 'observable_oracle'
    || !triggerValue.ok || !oracleValue.ok) failures.push('technical support lacks exact current accepted decision identity')
  if (renderTriggerAction({ trigger_action: triggerValue.value })?.trim() !== step.action.trim()) failures.push('technical support trigger differs from current accepted bytes')
  const referent = oracleValue.value?.referent
  if (referent?.kind !== 'request_field' || !text(referent.locator) || !text(referent.label) || !step.expected.trim().endsWith(referent.label)) failures.push('technical support expected lacks exact selected request-field oracle')
  const matchingField = check.assertions.some(assertion => assertion.kind === 'field' && LOCATIONS[assertion.location]
    && `${LOCATIONS[assertion.location]}.${assertion.path}` === referent?.locator)
  if (!matchingField || check.row_id !== row.row_id) failures.push('technical support lacks matching source-reviewed field boundary')
  const common = platform(trigger).filter(value => platform(oracle).some(other => sameSet([value], [other])))
  if (!sameSet(step.coordinates, common)) failures.push('technical support decision coordinates differ')
  return { ok: failures.length === 0, failures: failures.map(value => `${check.check_id}: ${value}`), checkedSupportingStep: failures.length ? null : structuredClone(step) }
}

export function classifyTechnicalOccupancySteps({ projection, technicalPlan, scenarios, mapping }) {
  const checks = [...(projection.plannedChecksByRowId?.values() ?? [])].flat()
  const support = checks.filter(check => check.supporting_step)
  if (!support.length) return { ok: true, failures: [], byScenarioTitle: new Map(), occupancyAudit: [] }
  if (!technicalPlan?.ok || !technicalPlan.present || !sameSet(checks, technicalPlan.checks)) return { ok: false, failures: ['technical support requires exact current planned-check block'], byScenarioTitle: new Map(), occupancyAudit: [] }
  const matches = support.map(check => matchSupportingStep(check, scenarios, mapping))
  const failures = matches.flatMap(result => result.failures)
  const byScenarioTitle = new Map()
  for (const result of matches.filter(value => value.ok)) byScenarioTitle.set(result.scenario_title, [...new Set([...(byScenarioTitle.get(result.scenario_title) ?? []), result.step_index])])
  return { ok: failures.length === 0, failures, byScenarioTitle, occupancyAudit: matches }
}

function matchSupportingStep(check, scenarios, mapping) {
  const step = check.supporting_step
  const declared = mapping?.[check.row_id]
  const titles = typeof declared === 'string' ? [declared] : Array.isArray(declared) ? declared : []
  const selected = titles.flatMap(title => scenarios.filter(scenario => scenario.title === title && !/\bout of scope\b|\bassumptions\b/i.test(scenario.category ?? '')))
  if (!titles.length || selected.length !== titles.length || new Set(titles).size !== titles.length) return { ok: false, failures: [`${check.check_id}: technical support has missing/ambiguous mapped scenario`] }
  const matches = selected.flatMap(scenario => {
    const coordinates = (scenario.matrix ?? []).map(({ surface, mode }) => ({ token: surface, mode }))
    if (!sameSet(coordinates, step.coordinates)) return []
    const genuine = genuineProjectionSteps(scenario).filter(value => !value.metadataFiltered).map(value => value.originalIndex)
    return (scenario.steps ?? []).flatMap((value, index) => genuine.includes(index) && value.action.trim() === step.action.trim() && value.expected.trim() === step.expected.trim()
      ? [{ scenario_title: scenario.title, step_index: index }] : [])
  })
  return matches.length === 1 ? { ok: true, failures: [], check_id: check.check_id, ...matches[0], execution: 'not_executed' }
    : { ok: false, failures: [`${check.check_id}: technical supporting pair missing or duplicated`] }
}
