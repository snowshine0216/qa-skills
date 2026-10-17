import { excludedFixture, projectionFixture, coordinate } from './projectionFixture.mjs'
import { deterministicObligationId } from '../../../lib/spineEvidence/sourceObligations.mjs'

export function retainedCoordinateFixture(requirement = 'required') {
  const input = excludedFixture()
  input.row.disposition = 'executable'
  delete input.row.reason
  input.row.contract = projectionFixture().row.contract
  const retained = structuredClone(input.row.coordinate_requirements[0])
  retained.requirement_id = 'independent-authoring'
  if (requirement === 'required') {
    const independent = structuredClone(input.obligationLedger.obligations[0])
    independent.variant_key = 'independent'
    independent.obligation_id = deterministicObligationId({ source_id: 'fixture', locator: 'line:1', kind: 'operation', variant_key: independent.variant_key })
    input.obligationLedger.obligations.push(independent)
    input.bindings.bindings.push({ obligation_id: independent.obligation_id, disposition: 'represented', targets: structuredClone(input.bindings.bindings[0].targets) })
    input.row.obligation_ids.push(independent.obligation_id)
    input.row.source_bridges.push({ ...structuredClone(input.row.source_bridges[0]), obligation_id: independent.obligation_id })
    retained.origin = { kind: 'obligation', obligation_id: independent.obligation_id }
  } else {
    input.spine.dimensions[0].values[0].feasibility = { routes: ['api'], authoring_surfaces: ['Library'] }
    retained.raw_coordinate = 'Library'
    retained.origin = { kind: 'spine-feasibility', provenance: { kind: 'dimension-source', value: 'fixture#line:1' } }
    retained.requirement = 'alternative'
    retained.alternative_group = 'reviewed-client-choice'
  }
  input.row.coordinate_requirements.push(retained)
  return input
}

export function excludeRetainedCoordinate(input) {
  const result = structuredClone(input)
  const requirement = result.row.coordinate_requirements.at(-1)
  if (requirement.origin.kind === 'obligation') result.row.decision_bridges[0].obligation_ids.push(requirement.origin.obligation_id)
  result.row.coordinate_exclusions.push({ requirement_id: requirement.requirement_id, coordinates: [{ ...coordinate }], decision_bridge_ids: ['bridge-copy'], reason: 'Separate accepted exclusion of the independent subject.' })
  return result
}
