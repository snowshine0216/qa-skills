import { stableDigest } from './suite.mjs'
import { supportsMutationGuard } from './mutationGuards.mjs'

export const RETRIEVAL_SUITES = Object.freeze(['phase0', 'phase45'])

const COMMON_FIELDS = Object.freeze([
  'case_id', 'feature_id', 'query', 'evidence_fixture', 'required_behavior',
  'required_negatives', 'primary_assertion', 'as_of', 'source_snapshot_id',
  'knowledge_snapshot_id', 'limit', 'positives', 'negatives', 'gates', 'fixtures',
])
const REQUIRED_COMMON_FIELDS = Object.freeze(COMMON_FIELDS.filter(key => key !== 'feature_id'))
const SUITE_FIELDS = Object.freeze({
  phase0: Object.freeze([
    'required_facets', 'assert_selected_facets', 'excluded_keys', 'exact_rank1',
    'expected_empty', 'mutation_guard',
  ]),
  phase45: Object.freeze([
    'min_overlap', 'expected_projection_errors', 'expected_empty', 'mutation_guard',
  ]),
})
const FIXTURE_FIELDS = Object.freeze([
  'artifact_id', 'label', 'search_text', 'facets', 'feature_keys', 'lineage_keys',
  'knowledge_snapshot_id', 'available_at', 'status', 'applies', 'boost',
  'projection_valid',
])
const REQUIRED_FIXTURE_FIELDS = Object.freeze(['artifact_id', 'label', 'search_text'])
const GATE_FIELDS = Object.freeze(['recall', 'precision', 'ndcg'])
const FIXTURE_STRING_FIELDS = Object.freeze([
  'artifact_id', 'label', 'search_text', 'knowledge_snapshot_id', 'available_at', 'status',
])
const FIXTURE_ARRAY_FIELDS = Object.freeze(['feature_keys', 'lineage_keys'])
const FIXTURE_BOOLEAN_FIELDS = Object.freeze(['applies', 'projection_valid'])
const STRING_FIELDS = Object.freeze([
  'case_id', 'query', 'evidence_fixture', 'required_behavior', 'required_negatives',
  'primary_assertion', 'as_of', 'source_snapshot_id', 'knowledge_snapshot_id',
])

const cloneValue = value => Array.isArray(value)
  ? value.map(cloneValue)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key, cloneValue(child)]))
    : value

const assertExactKeys = (value, allowed, path) => {
  const unknown = Object.keys(value).find(key => !allowed.includes(key))
  if (unknown) throw new Error(`${path} unknown field: ${unknown}`)
}

const assertRequiredKeys = (value, required, path) => {
  const missing = required.find(key => !Object.hasOwn(value, key))
  if (missing) throw new Error(`${path} missing required field: ${missing}`)
}

const assertPlainObject = (value, path) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${path} must be an object`)
}

const assertNonEmptyString = (value, path) => {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${path} must be a non-empty string`)
}

const assertStringArray = (value, path) => {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new Error(`${path} must be an array of strings`)
  }
}

const assertFacetMap = (value, path) => {
  assertPlainObject(value, path)
  Object.entries(value).forEach(([key, items]) => assertStringArray(items, `${path}.${key}`))
}

const assertCommonShapes = (value) => {
  STRING_FIELDS.forEach(key => assertNonEmptyString(value[key], key))
  if (value.feature_id !== undefined) assertNonEmptyString(value.feature_id, 'feature_id')
  if (!Number.isInteger(value.limit) || value.limit <= 0) throw new Error('limit must be a positive integer')
  assertStringArray(value.positives, 'positives')
  assertStringArray(value.negatives, 'negatives')
  if (value.positives.length === 0 && value.expected_empty !== true) {
    throw new Error('positives must be non-empty unless expected_empty is true')
  }
  if (value.negatives.length === 0) throw new Error('negatives must be a non-empty array of strings')
  if (!Array.isArray(value.fixtures) || value.fixtures.length === 0) throw new Error('fixtures must be a non-empty array')
}

const assertGates = (gates) => {
  assertPlainObject(gates, 'gates')
  assertExactKeys(gates, GATE_FIELDS, 'gates')
  assertRequiredKeys(gates, GATE_FIELDS, 'gates')
  GATE_FIELDS.forEach((key) => {
    if (!Number.isFinite(gates[key])) throw new Error(`gates.${key} must be a finite number`)
  })
}

const assertFixture = (fixture, index) => {
  const path = `fixtures[${index}]`
  assertPlainObject(fixture, path)
  assertExactKeys(fixture, FIXTURE_FIELDS, path)
  assertRequiredKeys(fixture, REQUIRED_FIXTURE_FIELDS, path)
  FIXTURE_STRING_FIELDS.filter(key => fixture[key] !== undefined)
    .forEach(key => assertNonEmptyString(fixture[key], `${path}.${key}`))
  FIXTURE_ARRAY_FIELDS.filter(key => fixture[key] !== undefined)
    .forEach(key => assertStringArray(fixture[key], `${path}.${key}`))
  FIXTURE_BOOLEAN_FIELDS.filter(key => fixture[key] !== undefined).forEach((key) => {
    if (typeof fixture[key] !== 'boolean') throw new Error(`${path}.${key} must be a boolean`)
  })
  if (fixture.facets !== undefined) assertFacetMap(fixture.facets, `${path}.facets`)
  if (fixture.boost !== undefined && !Number.isFinite(fixture.boost)) throw new Error(`${path}.boost must be a finite number`)
}

const assertSharedOptionalShapes = (value) => {
  if (value.expected_empty !== undefined && typeof value.expected_empty !== 'boolean') {
    throw new Error('expected_empty must be a boolean')
  }
}

const assertMutationGuard = (suite, guard) => {
  if (guard === undefined) return
  assertNonEmptyString(guard, 'mutation_guard')
  if (!supportsMutationGuard(guard)) throw new Error(`mutation_guard ${guard} is not supported for ${suite}`)
}

const assertPhase0Shapes = (value) => {
  if (value.required_facets !== undefined) assertFacetMap(value.required_facets, 'required_facets')
  if (value.assert_selected_facets !== undefined) assertFacetMap(value.assert_selected_facets, 'assert_selected_facets')
  if (value.excluded_keys !== undefined) assertStringArray(value.excluded_keys, 'excluded_keys')
  if (value.exact_rank1 !== undefined) assertNonEmptyString(value.exact_rank1, 'exact_rank1')
}

const assertPhase45Shapes = (value) => {
  if (value.min_overlap !== undefined && (!Number.isInteger(value.min_overlap) || value.min_overlap <= 0)) {
    throw new Error('min_overlap must be a positive integer')
  }
  if (value.expected_projection_errors !== undefined
    && (!Number.isInteger(value.expected_projection_errors) || value.expected_projection_errors < 0)) {
    throw new Error('expected_projection_errors must be a non-negative integer')
  }
}

export function normalizeEvaluationCaseDefinition(suite, value) {
  if (!RETRIEVAL_SUITES.includes(suite)) throw new Error(`unsupported retrieval suite: ${suite}`)
  assertPlainObject(value, 'definition')
  assertExactKeys(value, [...COMMON_FIELDS, ...SUITE_FIELDS[suite]], 'definition')
  assertRequiredKeys(value, REQUIRED_COMMON_FIELDS, 'definition')
  assertCommonShapes(value)
  assertGates(value.gates)
  value.fixtures.forEach(assertFixture)
  assertSharedOptionalShapes(value)
  assertMutationGuard(suite, value.mutation_guard)
  if (suite === 'phase0') assertPhase0Shapes(value)
  else assertPhase45Shapes(value)
  return cloneValue(value)
}

export const definitionDigest = definition => `sha256:${stableDigest(definition)}`
