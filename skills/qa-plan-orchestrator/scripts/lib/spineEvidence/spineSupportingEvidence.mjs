import { technicalSupportingStepShape, validateTechnicalOccupancyDeclaration } from './spineTechnicalOccupancy.mjs'
import { canonical, same, sameSet, shape, list, enumeration, oneOf, sourceRef } from './spineProjectionSchema.mjs'

const PLACEHOLDER = /^(?:unknown|TBD|TODO|unspecified|hypothetical|N\/A|as expected|works correctly)$/i
const concrete = value => typeof value === 'string' && /\S/.test(value) && !PLACEHOLDER.test(value.trim())
const refs = list(sourceRef, 1)
const empty = value => Array.isArray(value) && value.length === 0
const jsonValue = value => value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))
  || (typeof value === 'string' && (value === '' || concrete(value)))
  || (Array.isArray(value) && value.every(jsonValue))
  || (value !== null && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every(jsonValue))
const expectation = oneOf(
  shape({ op: enumeration('equals'), value: jsonValue }), shape({ op: enumeration('one-of'), values: list(jsonValue, 1) }),
  shape({ op: enumeration('present', 'absent') }), shape({ op: enumeration('type'), value: enumeration('string', 'number', 'integer', 'boolean', 'object', 'array', 'null') }),
  shape({ op: enumeration('same-as'), reference: concrete }), shape({ op: enumeration('fields-present'), fields: list(concrete, 1) }),
)
const assertion = oneOf(
  shape({ kind: enumeration('request-method'), expected: enumeration('GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS') }),
  shape({ kind: enumeration('request-path'), expected: concrete }),
  shape({ kind: enumeration('response-status'), expected: value => Number.isInteger(value) && value >= 100 && value <= 599 }),
  shape({ kind: enumeration('field'), location: enumeration('request-header', 'request-query', 'request-body', 'host-params', 'response-body', 'component-input', 'component-output'), path: concrete, expectation }),
  shape({ kind: enumeration('invocation'), target: concrete, expectation: enumeration('called', 'not-called', 'called-once') }),
)
export const plannedCheckShape = shape({
  check_id: concrete, row_id: concrete, status: enumeration('planned'), boundary: enumeration('frontend-host', 'modeling-service', 'client-adapter', 'test-observation'),
  probe: shape({ kind: enumeration('network-capture', 'unit-component'), target: concrete }), trigger_witness_ids: list(concrete, 1),
  obligation_ids: list(concrete, 1), source_refs: refs, assertions: list(assertion, 1, false),
}, { supporting_step: technicalSupportingStepShape })
const supportingContextShape = shape({ kind: enumeration('test-harness'), roles: list(enumeration('comparison-tolerance', 'selection-helper', 'request-correlation', 'fixture-assertion', 'stability-wait', 'cleanup'), 1), source_refs: refs, rationale: concrete })
const unique = values => [...new Map(values.map(value => [canonical(value), value])).values()]

export function validateSupportingEvidenceRows({ rows, byObligation, decisions }) {
  const failures = rows.flatMap(row => row.disposition === 'supporting-context' ? contextFailures(row, byObligation)
    : (row.planned_technical_checks ?? []).flatMap(check => plannedFailures(check, row, byObligation, decisions)))
  const checks = rows.flatMap(row => row.planned_technical_checks ?? [])
  if (new Set(checks.map(check => check.check_id)).size !== checks.length) failures.push('duplicate global planned technical check ID')
  for (const row of rows) {
    const declared = (row.planned_technical_checks ?? []).flatMap(check => check.obligation_ids ?? [])
    if (row.source_bridges.some(bridge => bridge.supports.includes('planned-technical-check') && !declared.includes(bridge.obligation_id))) failures.push(`${row.row_id}: planned technical source role lacks a check`)
  }
  return { ok: failures.length === 0, failures,
    plannedChecksByRowId: new Map(rows.map(row => [row.row_id, structuredClone(row.planned_technical_checks ?? [])])),
    supportingContextByRowId: new Map(rows.filter(row => row.disposition === 'supporting-context').map(row => [row.row_id, structuredClone(row.supporting_context)])) }
}

function contextFailures(row, byObligation) {
  const failures = []
  if (!supportingContextShape(row.supporting_context)) return [`${row.row_id}: invalid closed supporting context schema`]
  if (!row.obligation_ids.length || !row.obligation_ids.every(id => {
    const journey = byObligation.get(id)?.required_client_journey
    return journey?.status === 'not_applicable' && empty(journey.surfaces)
  })) failures.push('supporting context requires every immutable owner already not_applicable with empty surfaces')
  if (![row.required_coordinates, row.coordinate_requirements, row.coordinate_exclusions, row.decision_bridges].every(empty)) failures.push('supporting context cannot claim coordinates or decision exclusion')
  const expected = unique(row.obligation_ids.flatMap(id => byObligation.get(id)?.source_refs ?? []))
  if (!sameSet(row.supporting_context.source_refs, expected)) failures.push('supporting context immutable source union mismatch')
  if (!row.source_bridges.every(bridge => same(bridge.supports, ['supporting-context']))) failures.push('supporting context source roles must be exact')
  return failures.map(failure => `${row.row_id}: ${failure}`)
}

function plannedFailures(check, row, byObligation, decisions) {
  if (!plannedCheckShape(check)) return [`${row.row_id}: invalid closed planned technical check schema`]
  const failures = [...validateTechnicalOccupancyDeclaration({ check, row, decisions }).failures]
  if (check.row_id !== row.row_id || check.obligation_ids.some(id => !row.obligation_ids.includes(id))) failures.push('planned check row/owner mismatch')
  const refsFor = id => byObligation.get(id)?.source_refs ?? []
  const allowed = check.obligation_ids.flatMap(refsFor)
  if (!check.source_refs.every(ref => allowed.some(value => same(ref, value))) || !check.obligation_ids.every(id => refsFor(id).some(ref => check.source_refs.some(value => same(ref, value))))) failures.push('planned check borrows unknown or unrelated source refs')
  if (!check.obligation_ids.every(id => row.source_bridges.some(bridge => bridge.obligation_id === id && bridge.supports.includes('planned-technical-check')))) failures.push('planned check source bridge lacks exact technical role')
  if (!check.trigger_witness_ids.every(id => row.contract?.witnesses.some(witness => witness.witness_id === id))) failures.push('planned check names unknown UI trigger witness')
  if (check.probe.kind === 'network-capture' && check.assertions.some(value => value.kind === 'invocation' || ['component-input', 'component-output'].includes(value.location))) failures.push('network probe cannot claim component invocation/field')
  return failures.map(failure => `${row.row_id} check ${check.check_id}: ${failure}`)
}
