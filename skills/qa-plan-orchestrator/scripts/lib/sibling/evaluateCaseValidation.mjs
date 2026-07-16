// Case-validation rules (spec §9, plan Task 18b) that must pass before ANY
// case is scored -- a single invalid case invalidates the whole benchmark.
// Pure: returns a list of human-readable errors, never throws, never
// mutates its input.

function validateJudgmentRow(kase, j) {
  const errors = []
  if (![0, 1, 2].includes(j.judgment)) {
    errors.push(`case "${kase.id}": judgment "${j.judgment}" for page "${j.page_id}" is not one of 0|1|2`)
  }
  if (typeof j.rationale !== 'string' || j.rationale.trim() === '') {
    errors.push(`case "${kase.id}": judgment for page "${j.page_id}" is missing a rationale string`)
  }
  const hasFixtureRef = typeof j.page_body_fixture === 'string' && j.page_body_fixture.length > 0
  if (!hasFixtureRef && kase.type !== 'no-result') {
    errors.push(`case "${kase.id}": judgment for page "${j.page_id}" is missing its fixture reference (page_body_fixture)`)
  }
  return errors
}

function validateDuplicateIds(kase, judgments) {
  const errors = []
  const seen = new Set()
  for (const j of judgments) {
    if (seen.has(j.page_id)) {
      errors.push(`case "${kase.id}": duplicate page id "${j.page_id}" in judgments`)
    }
    seen.add(j.page_id)
  }
  return errors
}

function validateGrade2Count(kase, judgments) {
  const errors = []
  const grade2Count = judgments.filter((j) => j.judgment === 2).length

  if (grade2Count > 5) {
    errors.push(`case "${kase.id}": has ${grade2Count} grade-2 rows, more than the maximum of 5`)
  }
  if (!['positive', 'no-result'].includes(kase.type)) {
    errors.push(`case "${kase.id}": type must be "positive" or "no-result", got "${kase.type}"`)
    return errors
  }
  if (kase.type === 'positive' && (grade2Count < 1 || grade2Count > 5)) {
    errors.push(`case "${kase.id}": positive case must have 1-5 grade-2 rows, has ${grade2Count}`)
  }
  if (kase.type === 'no-result' && grade2Count !== 0) {
    errors.push(`case "${kase.id}": no-result case must have exactly 0 grade-2 rows, has ${grade2Count}`)
  }
  return errors
}

function validateOneCase(kase) {
  const judgments = kase.judgments || []
  return [
    ...validateDuplicateIds(kase, judgments),
    ...judgments.flatMap((j) => validateJudgmentRow(kase, j)),
    ...validateGrade2Count(kase, judgments),
  ]
}

export function validateCases(cases) {
  const errors = (cases || []).flatMap(validateOneCase)
  return { ok: errors.length === 0, errors }
}
