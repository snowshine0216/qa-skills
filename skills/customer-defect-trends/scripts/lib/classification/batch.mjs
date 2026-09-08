import { validateAssessment } from './assess.mjs'
import { TERMINAL_OUTCOMES } from './schema.mjs'

const asArray = (value) => (Array.isArray(value) ? value : [])

function throwBatch(kind, detail) {
  throw new Error(`${kind} assessment batch: ${detail}`)
}

function duplicateKeys(assessments) {
  const seen = new Set()
  const duplicates = []
  for (const assessment of assessments) {
    if (seen.has(assessment.key)) duplicates.push(assessment.key)
    else seen.add(assessment.key)
  }
  return duplicates
}

function foreignKeys(assessments, activeKeys) {
  const allowed = new Set(activeKeys)
  return assessments.map((row) => row.key).filter((key) => !allowed.has(key))
}

function missingKeys(assessments, activeKeys) {
  const present = new Set(assessments.map((row) => row.key))
  return activeKeys.filter((key) => !present.has(key))
}

function staleMembers(assessments, { snapshotId, digestByKey }) {
  return assessments.filter((assessment) => (
    assessment.snapshotId !== snapshotId
    || assessment.sourceBundleDigest !== digestByKey?.[assessment.key]
  ))
}

function nonTerminal(assessments) {
  return assessments.filter((assessment) => !TERMINAL_OUTCOMES.includes(assessment.outcome))
}

export function validateAssessmentBatch({
  activeKeys = [],
  snapshotId,
  digestByKey = {},
  assessments,
} = {}) {
  const rows = asArray(assessments)
  if (rows.length === 0) throwBatch('missing', 'empty assessment list is not success')
  rows.forEach(validateAssessment)
  const duplicates = duplicateKeys(rows)
  if (duplicates.length > 0) throwBatch('duplicate', duplicates.join(','))
  const foreign = foreignKeys(rows, activeKeys)
  if (foreign.length > 0) throwBatch('foreign', foreign.join(','))
  const missing = missingKeys(rows, activeKeys)
  if (missing.length > 0) throwBatch('missing', missing.join(','))
  const stale = staleMembers(rows, { snapshotId, digestByKey })
  if (stale.length > 0) throwBatch('stale', stale.map((row) => row.key).join(','))
  const invalid = nonTerminal(rows)
  if (invalid.length > 0) throwBatch('missing', `non-terminal ${invalid.map((row) => row.key).join(',')}`)
  return { ok: true, assessments: rows }
}
