import { COVERAGE_DISPOSITIONS } from '../contract/schema.mjs'

const trimmed = (value) => String(value ?? '').trim()
const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== ''

function requirementIds(requirements) {
  if (!Array.isArray(requirements)) return []
  return requirements.map((row) => trimmed(row?.id)).filter((id) => id !== '')
}

function selectedCaseIds(selectedCases) {
  if (!Array.isArray(selectedCases)) return []
  return selectedCases.map((row) => trimmed(row?.id)).filter((id) => id !== '')
}

function emptyCaseIdErrors(row, prefix) {
  if (!Array.isArray(row?.case_ids) || row.case_ids.length === 0) return []
  return [`${prefix}.case_ids must be an empty array`]
}

function nonEmptyStringList(values) {
  return Array.isArray(values) && values.some((item) => isNonEmptyString(item))
}

function selectedCaseErrors(row, prefix, caseIdSet) {
  if (!Array.isArray(row?.case_ids) || row.case_ids.length === 0) {
    return [`${prefix}.case_ids must be a non-empty array`]
  }
  return row.case_ids.flatMap((id, index) => (
    caseIdSet.has(id) ? [] : [`${prefix}.case_ids[${index}] is not in selected_cases`]
  ))
}

function lowerLevelErrors(row, prefix) {
  const errors = emptyCaseIdErrors(row, prefix)
  if (nonEmptyStringList(row?.evidence_refs)) return errors
  return [...errors, `${prefix}.evidence_refs must include a non-empty string`]
}

function rationaleErrors(row, prefix) {
  const errors = emptyCaseIdErrors(row, prefix)
  if (isNonEmptyString(row?.rationale)) return errors
  return [...errors, `${prefix}.rationale must be a non-empty string`]
}

function dispositionErrors(row, index, caseIdSet) {
  const prefix = `coverage_map[${index}]`
  const disposition = row?.disposition
  if (disposition === 'selected_case') return selectedCaseErrors(row, prefix, caseIdSet)
  if (disposition === 'lower_level') return lowerLevelErrors(row, prefix)
  if (disposition === 'deferred' || disposition === 'out_of_scope') {
    return rationaleErrors(row, prefix)
  }
  return [
    `${prefix}.disposition is not one of ${COVERAGE_DISPOSITIONS.join(', ')}`,
  ]
}

function coverageIndexErrors(coverageMap, requirementIdSet) {
  if (!Array.isArray(coverageMap)) return ['coverage_map must be an array']
  const seen = new Map()
  return coverageMap.flatMap((row, index) => {
    const id = trimmed(row?.requirement_id)
    const prefix = `coverage_map[${index}]`
    const errors = []
    if (id === '') return [`${prefix}.requirement_id must be a non-empty string`]
    if (!requirementIdSet.has(id)) errors.push(`${prefix}.requirement_id is not in requirements`)
    if (seen.has(id)) errors.push(`${prefix} duplicates requirement_id ${id}`)
    else seen.set(id, index)
    return errors
  })
}

function missingRequirementErrors(ids, coverageMap) {
  const covered = new Set(
    (Array.isArray(coverageMap) ? coverageMap : [])
      .map((row) => trimmed(row?.requirement_id))
      .filter((id) => id !== ''),
  )
  return ids
    .filter((id) => !covered.has(id))
    .map((id) => `requirement ${id} has no coverage_map row`)
}

function sourceIdErrors(selectedCases, requirementIdSet) {
  if (!Array.isArray(selectedCases)) return []
  return selectedCases.flatMap((row, caseIndex) => {
    const ids = Array.isArray(row?.source_requirement_ids) ? row.source_requirement_ids : []
    return ids.flatMap((id, index) => (
      requirementIdSet.has(id)
        ? []
        : [`selected_cases[${caseIndex}].source_requirement_ids[${index}] is not in requirements`]
    ))
  })
}

export function reconcileCoverage({ requirements, coverage_map, selected_cases } = {}) {
  if (!Array.isArray(requirements)) {
    return { ok: false, errors: ['requirements must be an array'] }
  }
  const ids = requirementIds(requirements)
  const requirementIdSet = new Set(ids)
  const caseIdSet = new Set(selectedCaseIds(selected_cases))
  const errors = [
    ...coverageIndexErrors(coverage_map, requirementIdSet),
    ...missingRequirementErrors(ids, coverage_map),
    ...(Array.isArray(coverage_map)
      ? coverage_map.flatMap((row, index) => dispositionErrors(row, index, caseIdSet))
      : []),
    ...sourceIdErrors(selected_cases, requirementIdSet),
  ]
  return errors.length === 0 ? { ok: true, errors: [] } : { ok: false, errors }
}
