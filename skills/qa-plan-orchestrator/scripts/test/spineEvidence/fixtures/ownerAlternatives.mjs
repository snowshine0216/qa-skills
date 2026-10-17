import { projectionFixture, sourceRef } from './projectionFixture.mjs'
import { deterministicObligationId } from '../../../lib/spineEvidence/sourceObligations.mjs'

export const report = { token: 'Library-Report', mode: 'authoring' }
export const dashboard = { token: 'Library-Dashboard', mode: 'authoring' }
export const webReport = { token: 'Webstation-Report', mode: 'authoring' }
const declaration = coordinates => coordinates.map(item => `${item.token}/${item.mode}`).join('; ')
const scenario = (title, coordinates) => `        - <P1> ${title}\n            - Applies to: ${declaration(coordinates)}\n            - Select Replace Report Filter with a copy of this filter.\n                - The report filter is an editable private copy.\n`

function withExecutableTarget(input, coordinates, index) {
  const result = structuredClone(input)
  const row = index === 0 ? result.row : structuredClone(result.row)
  row.contract.witnesses[0].coordinates = structuredClone(coordinates)
  if (index === 0) {
    result.planText = '- Core\n    - Copy ownership\n' + scenario('Copy remains private', coordinates)
    return result
  }
  const value = `Additional copy ${index}`, title = `Independent copy ${index}`
  row.row_id = `copy:${value}`
  result.spine.dimensions[0].values.push({ value, required_client_journey: { status: 'not_applicable', surfaces: [] } })
  result.bindings.bindings[0].targets.push({ dimension_id: 'copy', value })
  result.bindings.execution_projection.rows.push(row)
  result.mapping[row.row_id] = title
  result.planText += scenario(title, coordinates)
  return result
}

export function ownerAlternativeFixture(kind = 'equivalent', groups = [[dashboard]], targets = [[report]]) {
  const base = projectionFixture()
  base.obligationLedger.obligations[0].required_client_journey = { status: 'not_applicable', surfaces: [] }
  base.spine.dimensions[0].values[0].required_client_journey = { status: 'not_applicable', surfaces: [] }
  base.row.required_coordinates = []
  base.row.coordinate_requirements = []
  const input = targets.reduce(withExecutableTarget, base)
  const coordinates = [...groups.flat(), ...targets.flat()]
  input.spine.platform_matrix = [...new Set(coordinates.map(item => item.token))].map(token => ({ token,
    modes: [...new Set(coordinates.filter(item => item.token === token).map(item => item.mode))] }))
  const owner = structuredClone(input.row)
  delete owner.contract
  owner.row_id = 'copy:Reused owner'
  owner.disposition = kind
  owner.reason = 'Reviewed shared UI behavior with retained API client feasibility.'
  owner.coordinate_requirements = groups.map((choices, index) => ({ requirement_id: `client-${index}`, raw_coordinate: 'Library',
    origin: { kind: 'spine-feasibility', provenance: { kind: 'dimension-source', value: 'fixture#line:1' } },
    requirement: 'alternative', alternative_group: `api-client-${index}`, target_coordinates: structuredClone(choices),
    source_refs: [{ ...sourceRef }], decision_bridge_ids: [], rationale: 'Reviewed client choices.' }))
  if (kind === 'equivalent') {
    owner.equivalent_to = input.rowId
    owner.equivalence_evidence_refs = [{ ...sourceRef }]
  } else {
    owner.ui_witness_row_ids = input.bindings.execution_projection.rows.map(row => row.row_id)
    owner.technical_topics = [{ kind: 'transport', statement: 'Transport remains unresolved.', source_refs: [{ ...sourceRef }] }]
  }
  const ownerValue = { value: 'Reused owner', feasibility: { routes: ['api'], authoring_surfaces: ['Library'] },
    required_client_journey: { status: 'not_applicable', surfaces: [] } }
  input.spine.dimensions[0].values.push(ownerValue)
  input.bindings.bindings[0].targets.push({ dimension_id: 'copy', value: ownerValue.value })
  input.bindings.execution_projection.rows.push(owner)
  return { ...input, owner, ownerValue }
}

export function withOwnerRequiredCoordinate(input, coordinate) {
  const result = structuredClone(input)
  const obligation = structuredClone(result.obligationLedger.obligations[0])
  obligation.variant_key = 'owner'
  obligation.obligation_id = deterministicObligationId({ source_id: 'fixture', locator: 'line:1', kind: 'operation', variant_key: 'owner' })
  obligation.required_client_journey = { status: 'required', surfaces: [declaration([coordinate])] }
  result.obligationLedger.obligations.push(obligation)
  result.bindings.bindings[0].targets = result.bindings.bindings[0].targets.filter(target => target.value !== result.ownerValue.value)
  result.bindings.bindings.push({ obligation_id: obligation.obligation_id, disposition: 'represented', targets: [{ dimension_id: 'copy', value: result.ownerValue.value }] })
  result.owner.obligation_ids = [obligation.obligation_id]
  result.owner.source_bridges = [{ obligation_id: obligation.obligation_id, source_refs: [{ ...sourceRef }], supports: ['trigger', 'transition', 'oracle'] }]
  result.owner.required_coordinates = [structuredClone(coordinate)]
  result.owner.coordinate_requirements.push({ requirement_id: 'required-owner', raw_coordinate: declaration([coordinate]),
    origin: { kind: 'obligation', obligation_id: obligation.obligation_id }, requirement: 'required', target_coordinates: [structuredClone(coordinate)],
    source_refs: [{ ...sourceRef }], decision_bridge_ids: [], rationale: 'Independent source-required owner coordinate.' })
  result.ownerValue.required_client_journey = structuredClone(obligation.required_client_journey)
  return result
}

export function withExcludedOwnerAlternative(input) {
  const result = structuredClone(input), coordinates = structuredClone(result.owner.coordinate_requirements[0].target_coordinates)
  const decision = { question_id: 'd-owner', claim_key: 'claim-owner', implicated_property: 'applicability', status: 'accepted', selected_choice_id: 'not-applicable',
    other_payload: null, coverage_coordinates: coordinates.map(item => ({ kind: 'platform', ...item })), evidence_refs: [],
    choices: [{ choice_id: 'not-applicable', closing_value: { decision: 'not_applicable' } }] }
  result.decisions['d-owner'] = decision
  result.owner.decision_bridges = [{ bridge_id: 'bridge-owner', decision_id: 'd-owner', question_id: 'd-owner', claim_key: 'claim-owner',
    implicated_property: 'applicability', selected_choice_id: 'not-applicable', selected_value: { decision: 'not_applicable' }, effect: 'exclude',
    subject: { behavior_key: 'owner-client', coordinates }, obligation_ids: [...result.owner.obligation_ids], source_refs: [{ ...sourceRef }],
    target_row_ids: [result.owner.row_id], rationale: 'Reviewed exact owner alternative exclusion.', original_coordinates: structuredClone(decision.coverage_coordinates), decision_evidence_refs: [] }]
  result.owner.coordinate_exclusions = [{ requirement_id: 'client-0', coordinates: structuredClone(coordinates), decision_bridge_ids: ['bridge-owner'], reason: 'All choices in this group explicitly excluded.' }]
  return result
}
