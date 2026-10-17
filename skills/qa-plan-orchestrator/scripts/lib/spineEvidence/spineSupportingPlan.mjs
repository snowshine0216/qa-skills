import { sameSet, shape, list, enumeration } from './spineProjectionSchema.mjs'
import { plannedCheckShape } from './spineSupportingEvidence.mjs'
import { coordinateKey } from './spineProjectionCoordinates.mjs'

const START = '<!-- qpo-planned-technical-checks:start -->'
const END = '<!-- qpo-planned-technical-checks:end -->'
const payloadShape = shape({ schema: enumeration('qpo-planned-technical-checks/v1'), checks: list(plannedCheckShape, 1) })
const invalid = failure => ({ ok: false, present: true, checks: [], failures: [failure] })

export function parsePlannedTechnicalChecks(planText) {
  const text = String(planText ?? '')
  const starts = text.split(START).length - 1
  const ends = text.split(END).length - 1
  if (!starts && !ends) return { ok: true, present: false, checks: [], failures: [] }
  if (starts !== 1 || ends !== 1) return invalid('planned technical block needs exactly one matched marker pair')
  const begin = text.indexOf(START)
  const end = text.indexOf(END)
  const section = /^## Source Traceability Audit\s*$/m.exec(text)
  if (!section || begin < section.index || end < begin) return invalid('planned technical block outside Source Traceability Audit section')
  const followingHeading = /^## /m.exec(text.slice(section.index + section[0].length))
  if (followingHeading && end >= section.index + section[0].length + followingHeading.index) return invalid('planned technical block outside Source Traceability Audit section')
  if (!/^\|.*\|\s*$/m.test(text.slice(section.index + section[0].length, begin))) return invalid('planned technical block must follow existing source table')
  const fence = /^\s*```json\s*\n([\s\S]*?)\n```\s*$/.exec(text.slice(begin + START.length, end))
  if (!fence || fence[1].includes('```')) return invalid('planned technical block requires one exact JSON fence')
  let payload
  try { payload = JSON.parse(fence[1]) } catch { return invalid('planned technical block contains malformed JSON') }
  if (!payloadShape(payload) || new Set(payload.checks.map(check => check.check_id)).size !== payload.checks.length) return invalid('invalid or duplicate planned technical check payload')
  return { ok: true, present: true, checks: payload.checks, failures: [] }
}

export function stripPlannedTechnicalBlock(planText) {
  const text = String(planText ?? '')
  const begin = text.indexOf(START)
  const end = text.indexOf(END)
  return begin >= 0 && end >= begin ? text.slice(0, begin) + text.slice(end + END.length) : text
}

export function provePlannedTechnicalChecks({ projection, technicalPlan, rowProofs }) {
  const declared = [...(projection.plannedChecksByRowId?.values() ?? [])].flat()
  const failures = []
  if (technicalPlan && !technicalPlan.ok) failures.push(...technicalPlan.failures)
  if (declared.length && (!technicalPlan?.ok || !technicalPlan.present)) failures.push('required planned technical check block missing or invalid')
  if (!declared.length && technicalPlan?.present) failures.push('unused planned technical check block')
  const matched = sameSet(declared, technicalPlan?.checks ?? [])
  if (!matched) failures.push('planned technical checks differ from exact source-reviewed declarations')
  const checks = declared.map(check => technicalCheckProof(check, projection, rowProofs, Boolean(technicalPlan?.ok && matched)))
  failures.push(...checks.flatMap(check => check.failures))
  const auditByRowId = new Map([...projection.plannedChecksByRowId.entries()].filter(([, values]) => values.length).map(([id, values]) => {
    const pass = values.every(value => checks.find(check => check.check_id === value.check_id)?.ok)
    return [id, { technical_coverage: pass ? 'planned_and_present' : 'missing_or_invalid', technical_execution: 'not_executed' }]
  }))
  return { ok: failures.length === 0, failures, checks, auditByRowId }
}

function technicalCheckProof(check, projection, rowProofs, declaredPresent) {
  const proof = rowProofs.get(check.row_id)
  const assignments = (proof?.witnessAssignments ?? []).filter(value => check.trigger_witness_ids.includes(value.witness_id))
  const coverage = new Set(assignments.flatMap(value => value.coordinates.map(coordinateKey)))
  const required = projection.requiredCoordinatesByRowId.get(check.row_id) ?? []
  const triggered = proof?.ok && check.trigger_witness_ids.every(id => assignments.some(value => value.witness_id === id))
    && required.every(coordinate => coverage.has(coordinateKey(coordinate)))
  const failures = [...(!declaredPresent ? [`${check.check_id}: exact planned technical check missing`] : []), ...(!triggered ? [`${check.check_id}: complete required UI trigger witness missing`] : [])]
  return { check_id: check.check_id, row_id: check.row_id, ok: failures.length === 0, failures,
    status: 'planned', execution: 'not_executed', scenario_titles: [...new Set(assignments.map(value => value.scenario_title))] }
}
