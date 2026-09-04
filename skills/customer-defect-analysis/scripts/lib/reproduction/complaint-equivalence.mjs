import { isEvidenceLocator, isSubstantiveEvidenceValue } from '../causation/evidence-values.mjs'

export const DIMENSION_IDS = Object.freeze([
  'vizType', 'slots', 'filtersAndParameters', 'target', 'customerSymptom',
])

export const V2_DIMENSION_IDS = Object.freeze([
  ...DIMENSION_IDS, 'surface', 'objectKind',
])

export const VERDICTS = Object.freeze(['match', 'mismatch', 'unknown'])

export const OUTCOMES = Object.freeze(['equivalent', 'nearby-split', 'not-reproduced', 'blocked'])

const TOP_LEVEL_KEYS = Object.freeze(['schemaVersion', 'comparedTo', 'dimensions', 'outcome'])
const ROW_KEYS = Object.freeze(['id', 'loadBearing', 'verdict', 'observed', 'evidence'])
const COMPARED_TO = 'customer-complaint-contract'
const LOCATOR_PREFIX = /^(?:inhouse|ticket|analysis)\//

export function deriveEquivalenceOutcome(dimensions) {
  const loadBearing = (Array.isArray(dimensions) ? dimensions : []).filter((row) => row?.loadBearing === true)
  if (loadBearing.length === 0) return 'not-reproduced'
  if (loadBearing.some((row) => row.verdict === 'mismatch')) return 'nearby-split'
  if (loadBearing.every((row) => row.verdict === 'match')) return 'equivalent'
  return 'blocked'
}

export function validateReproductionEquivalence(record) {
  if (!isRecord(record)) return { valid: false, errors: ['reproduction equivalence must be an object'] }
  const errors = [
    ...shapeErrors(record),
    ...dimensionErrors(record.dimensions, record.schemaVersion),
    ...outcomeErrors(record),
  ]
  return { valid: errors.length === 0, errors }
}

function shapeErrors(record) {
  return [
    ...([1, 2].includes(record.schemaVersion) ? [] : ['schemaVersion must be 1 or 2']),
    ...(record.comparedTo === COMPARED_TO ? [] : ['comparedTo must be customer-complaint-contract']),
    ...(hasOnlyKeys(record, TOP_LEVEL_KEYS) ? [] : ['reproduction equivalence has extra or missing top-level keys']),
  ]
}

function dimensionIdsFor(schemaVersion) {
  return schemaVersion === 2 ? V2_DIMENSION_IDS : DIMENSION_IDS
}

function dimensionListError(ids) {
  return `dimensions must contain ${ids.slice(0, -1).join(', ')}, and ${ids.at(-1)} once`
}

function dimensionErrors(dimensions, schemaVersion) {
  const expected = dimensionIdsFor(schemaVersion)
  const message = dimensionListError(expected)
  if (!Array.isArray(dimensions) || dimensions.length !== expected.length) {
    return [message]
  }
  const ids = dimensions.map((row) => row?.id)
  const unique = new Set(ids).size === expected.length
  const complete = expected.every((id) => ids.includes(id))
  if (!unique || !complete) return [message]
  return dimensions.flatMap(rowErrors)
}

function rowErrors(row) {
  if (!isRecord(row) || !hasOnlyKeys(row, ROW_KEYS)) {
    return [`dimension ${row?.id ?? 'unknown'} must have id, loadBearing, verdict, observed, and evidence`]
  }
  return [
    ...(row.loadBearing === true ? [] : [`${row.id}.loadBearing must be true`]),
    ...(VERDICTS.includes(row.verdict) ? [] : [`${row.id}.verdict must be one of ${VERDICTS.join(', ')}`]),
    ...(isSubstantiveEvidenceValue(row.observed) ? [] : [`${row.id}.observed must be a substantive observation`]),
    ...(hasReproductionLocators(row.evidence)
      ? []
      : [`${row.id}.evidence must be a nonempty array of inhouse/, ticket/, or analysis/ locators`]),
  ]
}

function outcomeErrors(record) {
  if (!OUTCOMES.includes(record.outcome)) {
    return [`outcome must be one of ${OUTCOMES.join(', ')}`]
  }
  return record.outcome === deriveEquivalenceOutcome(record.dimensions)
    ? []
    : ['outcome must equal the derived equivalence outcome']
}

function hasReproductionLocators(value) {
  return Array.isArray(value) && value.length > 0 && value.every(isReproductionLocator)
}

function isReproductionLocator(value) {
  return isEvidenceLocator(value) && LOCATOR_PREFIX.test(value.trim())
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function hasOnlyKeys(value, keys) {
  const actual = Object.keys(value)
  return actual.length === keys.length && actual.every((key) => keys.includes(key))
}
