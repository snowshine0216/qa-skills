// Pure validation and tally of a pilot's assessments.json against its sample.

export const BLOCKER_CATEGORIES = Object.freeze([
  'env-not-configured',
  'fix-not-in-env', 'inclusion-unknown', 'missing-repro', 'missing-env-or-data',
  'missing-credentials', 'unsupported-surface', 'other',
])

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const hasText = (v) => typeof v === 'string' && v.trim() !== ''

const categoryError = ({ key, testable, category }) => {
  if (testable) return category === null || category === undefined ? null : `${key}: a testable defect has category null`
  return BLOCKER_CATEGORIES.includes(category) ? null : `${key}: category must be one of ${BLOCKER_CATEGORIES.join(', ')}`
}

const entryErrors = (entry) => {
  if (typeof entry.testable !== 'boolean') return [`${entry.key}: testable must be true or false`]
  return [
    categoryError(entry),
    hasText(entry.reason) ? null : `${entry.key}: reason is empty`,
    Array.isArray(entry.evidence) && entry.evidence.some(hasText) ? null : `${entry.key}: evidence needs at least one entry`,
  ].filter(Boolean)
}

const coverageErrors = (sampleKeys, keys) => {
  const counts = keys.reduce((acc, k) => ({ ...acc, [k]: (acc[k] ?? 0) + 1 }), {})
  return [
    ...sampleKeys.filter((k) => !counts[k]).map((k) => `${k}: not assessed`),
    ...Object.keys(counts).filter((k) => !sampleKeys.includes(k)).map((k) => `${k}: not in the sample`),
    ...Object.keys(counts).filter((k) => counts[k] > 1).map((k) => `${k}: assessed more than once`),
  ]
}

// [] when every sampled key has exactly one valid entry; otherwise one message per problem.
export const validateAssessments = (sampleKeys, entries) => {
  if (!Array.isArray(entries)) return ['assessments.json must be a JSON array']
  const shapeErrors = entries.flatMap((e, i) => (isObject(e) && hasText(e.key) ? [] : [`entry ${i + 1}: not an object`]))
  const valid = entries.filter((e) => isObject(e) && hasText(e.key))
  return [...shapeErrors, ...coverageErrors(sampleKeys, valid.map((e) => e.key)), ...valid.flatMap(entryErrors)]
}

// Counts per outcome and blocker category; rows follow the sample order. Call after validateAssessments.
export const summarizeAssessments = (sampleKeys, entries) => {
  const rows = sampleKeys
    .map((key) => entries.find((e) => e.key === key))
    .map(({ key, testable, category, reason }) => ({ key, testable, category: testable ? null : category, reason }))
  const blocked = rows.filter((r) => !r.testable)
  return {
    sampled: rows.length,
    testable: rows.length - blocked.length,
    notTestable: blocked.length,
    byCategory: blocked.reduce((acc, r) => ({ ...acc, [r.category]: (acc[r.category] ?? 0) + 1 }), {}),
    rows,
  }
}
