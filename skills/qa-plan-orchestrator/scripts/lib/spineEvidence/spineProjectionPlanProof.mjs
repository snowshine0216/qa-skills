import { classifyTechnicalOccupancySteps } from './spineTechnicalOccupancy.mjs'
import { provePlannedTechnicalChecks } from './spineSupportingPlan.mjs'
import { proveProjectedSpineRow } from './spineProjectionProof.mjs'
import { coordinateKey } from './spineProjectionCoordinates.mjs'

const executable = scenario => !/\bout of scope\b|\bassumptions\b/i.test(String(scenario.category ?? ''))
const validTitles = value => typeof value === 'string' ? /\S/.test(value)
  : Array.isArray(value) && value.length > 0 && new Set(value).size === value.length && value.every(title => typeof title === 'string' && /\S/.test(title))

export function proveProjectionCoverage({ projection, scenarios, mapping, technicalPlan }) {
  if (!projection?.ok || projection.mode !== 'projected') return { ok: false, failures: projection?.failures?.length ? projection.failures : ['missing checked execution projection'], rows: [], rowProofs: new Map() }
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) return { ok: false, failures: ['missing explicit projected mapping'], rows: [], rowProofs: new Map() }
  const failures = Object.keys(mapping).flatMap(id => projection.dispositionsByRowId.get(id) === 'executable' ? [] : [`unknown or nonexecutable projected mapping row: ${id}`])
  const live = (scenarios ?? []).filter(executable)
  const occupancy = classifyTechnicalOccupancySteps({ projection, technicalPlan, scenarios: live, mapping })
  failures.push(...occupancy.failures)
  const rowProofs = new Map(projection.rows.filter(row => row.disposition === 'executable').map(row => [row.row_id, executableRowProof(row, { projection, live, mapping, occupancy })]))
  const technicalProof = provePlannedTechnicalChecks({ projection, technicalPlan, rowProofs })
  failures.push(...technicalProof.failures)
  for (const [id, audit] of technicalProof.auditByRowId) if (audit.technical_coverage !== 'planned_and_present') rowProofs.set(id, { ...rowProofs.get(id), ok: false, failures: ['required planned technical coverage missing or invalid'] })
  for (const row of projection.rows.filter(item => item.disposition !== 'executable')) rowProofs.set(row.row_id, dispositionProof(row, projection, rowProofs))
  for (const [id, proof] of rowProofs) failures.push(...proof.failures.map(failure => `${id}: ${failure}`))
  const rows = projection.effectiveObligationRows.map(obligation => obligationAudit(obligation, projection, rowProofs, technicalProof.auditByRowId))
  failures.push(...rows.filter(row => row.status !== 'pass').map(row => `obligation ${row.id}: ${row.reason}`))
  return { ok: failures.length === 0, failures: [...new Set(failures)], rows, rowProofs, technicalProof, occupancy }
}

function executableRowProof(row, { projection, live, mapping, occupancy }) {
  const value = mapping[row.row_id]
  if (!validTitles(value)) return { ok: false, failures: ['invalid/missing projected title mapping'], witnessAssignments: [] }
  const titles = typeof value === 'string' ? [value] : value
  const failures = titles.flatMap(title => live.filter(scenario => scenario.title === title).length === 1 ? [] : [`missing or ambiguous executable mapping title: ${title}`])
  if (failures.length) return { ok: false, failures, witnessAssignments: [] }
  return proveProjectedSpineRow({ row, mappedScenarios: titles.map(title => live.find(scenario => scenario.title === title)),
    requiredCoordinates: projection.requiredCoordinatesByRowId.get(row.row_id), alternativeGroups: projection.alternativeCoordinateGroupsByRowId.get(row.row_id), supportingStepIndexesByScenarioTitle: occupancy.ok ? occupancy.byScenarioTitle : new Map() })
}

function dispositionProof(row, projection, rowProofs) {
  if (row.disposition === 'supporting-context') return { ok: true, failures: [], witnessAssignments: [] }
  if (row.disposition === 'excluded') return { ok: true, failures: [], witnessAssignments: [] }
  const ids = row.disposition === 'equivalent' ? [row.equivalent_to] : row.ui_witness_row_ids
  const required = projection.requiredCoordinatesByRowId.get(row.row_id) ?? []
  const failures = ids.flatMap(id => {
    const proof = rowProofs.get(id)
    if (!proof?.ok || projection.dispositionsByRowId.get(id) !== 'executable') return [`${row.disposition} target is not proved executable: ${id}`]
    const coverage = new Set(proof.witnessAssignments.flatMap(witness => witness.coordinates.map(coordinateKey)))
    return required.every(coordinate => coverage.has(coordinateKey(coordinate))) ? [] : [`${row.disposition} target loses owner required coordinates: ${id}`]
  })
  if (required.length && !ids.length) failures.push('required client journey has no proved executable target')
  const provedAssignments = ids.flatMap(id => {
    const proof = rowProofs.get(id)
    return proof?.ok && projection.dispositionsByRowId.get(id) === 'executable' ? proof.witnessAssignments : []
  })
  const coverage = new Set(provedAssignments.flatMap(witness => witness.coordinates.map(coordinateKey)))
  const alternatives = projection.alternativeCoordinateGroupsByRowId.get(row.row_id) ?? []
  failures.push(...alternatives.filter(group => group.coordinates.length && !group.coordinates.some(coordinate => coverage.has(coordinateKey(coordinate))))
    .map(group => `${row.disposition} owner alternative group has no proved retained choice: ${group.name}`))
  return { ok: failures.length === 0, failures, witnessAssignments: ids.flatMap(id => rowProofs.get(id)?.witnessAssignments ?? []) }
}

function obligationAudit(obligation, projection, rowProofs, technicalAudits) {
  const passed = obligation.row_ids.length > 0 && obligation.row_ids.every(id => rowProofs.get(id)?.ok)
  const dispositions = obligation.row_ids.map(id => projection.dispositionsByRowId.get(id))
  const technical = dispositions.includes('unresolved-technical')
  const supporting = dispositions.every(value => value === 'supporting-context')
  const planned = obligation.row_ids.map(id => technicalAudits.get(id)).filter(Boolean)
  return { ...obligation, status: passed ? 'pass' : 'fail', reason: passed ? 'all source targets proved or accepted disposition' : 'one or more original source targets failed',
    ...(supporting ? { context_coverage: 'retained', client_journey: 'not_required', product_proof: 'not_claimed', runtime_execution: 'not_claimed' } : {}),
    ...(planned.length ? { technical_coverage: planned.every(audit => audit.technical_coverage === 'planned_and_present') ? 'planned_and_present' : 'missing_or_invalid', technical_execution: 'not_executed' } : {}),
    ...(technical ? { technical_contract: 'unresolved', client_journey: passed ? 'proved' : 'fail' } : {}) }
}
