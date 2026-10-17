import { canonical, same, sameSet } from './spineProjectionSchema.mjs'

const unique = values => [...new Map(values.map(value => [canonical(value), value])).values()]
export const coordinateKey = row => `${row.token ?? row.surface}/${row.mode}`
const clientHosts = ['Library', 'Workstation', 'Webstation', 'BIWeb']

export function projectionCoordinates(row, { spine, raw, byObligation }) {
  const requirements = row.coordinate_requirements
  const failures = []
  if (new Set(requirements.map(item => item.requirement_id)).size !== requirements.length) failures.push('duplicate coordinate requirement')
  const expected = row.obligation_ids.flatMap(id => {
    const journey = byObligation.get(id)?.required_client_journey
    return journey?.status === 'required' ? journey.surfaces.map(value => ({ id, value })) : []
  })
  const declared = requirements.filter(item => item.origin.kind === 'obligation')
  if (!sameSet(expected, declared.map(item => ({ id: item.origin.obligation_id, value: item.raw_coordinate })))) failures.push('source-required coordinate accounting mismatch')
  for (const item of requirements) failures.push(...requirementFailures(item, row, { spine, raw, byObligation }))
  const required = unique(requirements.filter(item => item.requirement === 'required').flatMap(item => item.target_coordinates))
  if (!sameSet(required, row.required_coordinates)) failures.push('required coordinate union mismatch')
  for (const exclusion of row.coordinate_exclusions) failures.push(...exclusionFailures(exclusion, row))
  const remaining = item => item.target_coordinates.filter(coordinate => !row.coordinate_exclusions.some(exclusion => exclusion.requirement_id === item.requirement_id && exclusion.coordinates.some(value => same(value, coordinate))))
  const retained = unique(requirements.filter(item => item.requirement === 'required').flatMap(remaining))
  const alternatives = alternativeGroups(requirements, remaining)
  failures.push(...feasibilityFailures(row, raw))
  if (row.disposition === 'excluded') {
    if (retained.length || alternatives.some(group => group.coordinates.length)) failures.push('whole-row exclusion leaves required/client coordinates')
    if (!row.obligation_ids.every(id => row.decision_bridges.some(bridge => bridge.effect === 'exclude' && bridge.obligation_ids.includes(id)))) failures.push('whole-row exclusion lacks source behavior authority')
  }
  return { failures: failures.map(value => `${row.row_id}: ${value}`), retained, alternatives }
}

function requirementFailures(item, row, { spine, raw, byObligation }) {
  const failures = []
  if (!item.target_coordinates.every(coordinate => (spine.platform_matrix ?? []).some(entry => entry.token === coordinate.token && (entry.modes ?? []).includes(coordinate.mode)))) failures.push('off-menu executable coordinate')
  if (item.origin.kind === 'obligation') {
    const obligation = byObligation.get(item.origin.obligation_id)
    if (item.requirement !== 'required' || !row.obligation_ids.includes(item.origin.obligation_id) || !sameSet(item.source_refs, obligation?.source_refs ?? [])) failures.push('required source coordinate provenance mismatch')
  } else if (item.requirement !== 'alternative' || !raw.provenance.some(value => same(value, item.origin.provenance))) failures.push('alternative coordinate provenance mismatch')
  if (item.decision_bridge_ids.some(id => !row.decision_bridges.some(bridge => bridge.bridge_id === id))) failures.push('unknown coordinate decision bridge')
  return failures
}

function exclusionFailures(exclusion, row) {
  const requirement = row.coordinate_requirements.find(item => item.requirement_id === exclusion.requirement_id)
  if (!requirement || exclusion.coordinates.some(coordinate => !requirement.target_coordinates.some(value => same(value, coordinate)))) return ['exclusion names unknown coordinate requirement/subset']
  const bridges = exclusion.decision_bridge_ids.map(id => row.decision_bridges.find(bridge => bridge.bridge_id === id))
  if (bridges.some(bridge => !bridge || bridge.effect !== 'exclude')) return ['coordinate exclusion lacks accepted exclusion bridge']
  if (requirement.origin.kind === 'obligation' && !bridges.every(bridge => bridge.obligation_ids.includes(requirement.origin.obligation_id))) return ['coordinate exclusion has wrong obligation subject']
  return exclusion.coordinates.every(coordinate => bridges.some(bridge => bridge.subject.coordinates.some(value => same(value, coordinate)))) ? [] : ['coordinate exclusion outside decision subject']
}

function alternativeGroups(requirements, remaining) {
  const names = [...new Set(requirements.filter(item => item.requirement === 'alternative').map(item => item.alternative_group))]
  return names.map(name => ({ name, coordinates: unique(requirements.filter(item => item.alternative_group === name).flatMap(remaining)) }))
}

function feasibilityFailures(row, raw) {
  if (row.disposition === 'supporting-context') return []
  const feasibility = raw.value?.feasibility
  if (!(feasibility?.routes ?? []).includes('api') || raw.value?.role === 'collapsed') return []
  const hosts = (feasibility.authoring_surfaces ?? []).filter(host => clientHosts.includes(host))
  const declared = row.coordinate_requirements.filter(item => item.origin.kind === 'spine-feasibility').map(item => item.raw_coordinate)
  return hosts.every(host => declared.includes(host)) ? [] : ['API client alternative metadata lost']
}
