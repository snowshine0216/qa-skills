// Case-shape validation (mirrors scripts/lib/sibling/evaluateCaseValidation.mjs's
// pattern: a single invalid case invalidates the whole benchmark run — plan
// Item 6's "validate the CASES themselves before scoring... a malformed case
// file must fail loudly rather than score vacuously"). Pure: returns a list
// of human-readable errors, never throws, never mutates its input.
const VALID_FEATURE_TYPES = ['parity-port', 'enhancement', 'net-new']
const VALID_APPLICABILITY = ['required', 'not-applicable']
const VALID_SOURCES = ['operator-declaration', 'parity-map']
export const MIN_CASES = 30

// Operator-verified false-positive declaration strings (plan Item 6.1, verbatim)
// that must always be present and always labeled `throws` — a regression pin so
// a later edit can never quietly drop the exact case this suite exists to hold.
export const REQUIRED_THROWS_DECLARATIONS = [
  'this is not an enhancement',
  'please review enhancement, parity-map, invocation handling',
  'qa BCIN-9999 with the usual flow',
  'feature_type=parity-map',
  'feature_type=enhancement capability_applicability=maybe',
  'feature_type=parity-port legacy_reference=foo capability_applicability=required trailing',
  'feature_type=enhancement capability_applicability=not-applicable legacy_reference=x',
]

function expectedFlavor(expected) {
  const flavors = ['throws', 'halt', 'decided'].filter((k) => expected?.[k] === true)
  return flavors.length === 1 ? flavors[0] : null
}

function validateDecidedShape(kase, errors) {
  const e = kase.expected
  if (!VALID_FEATURE_TYPES.includes(e.feature_type)) {
    errors.push(`case "${kase.id}": expected.feature_type "${e.feature_type}" is not one of ${VALID_FEATURE_TYPES.join('|')}`)
  }
  if (!VALID_APPLICABILITY.includes(e.capability_applicability)) {
    errors.push(`case "${kase.id}": expected.capability_applicability "${e.capability_applicability}" is not one of ${VALID_APPLICABILITY.join('|')}`)
  }
  if (!VALID_SOURCES.includes(e.source)) {
    errors.push(`case "${kase.id}": expected.source "${e.source}" is not one of ${VALID_SOURCES.join('|')}`)
  }
}

function validateExpectedShape(kase, errors) {
  const flavor = expectedFlavor(kase.expected)
  if (!flavor) {
    errors.push(`case "${kase.id}": expected must be exactly one of {throws:true} | {halt:true} | {decided:true,...}, got ${JSON.stringify(kase.expected)}`)
    return
  }
  if (flavor === 'decided') validateDecidedShape(kase, errors)
}

function validateOneCase(kase, errors) {
  if (!kase || typeof kase.id !== 'string' || !kase.id) {
    errors.push(`case is missing a string id: ${JSON.stringify(kase)}`)
    return
  }
  if (typeof kase.declaration !== 'string') {
    errors.push(`case "${kase.id}": declaration must be a string (use "" for the empty channel), got ${JSON.stringify(kase.declaration)}`)
  }
  if (kase.mapEntryFixture !== null && (typeof kase.mapEntryFixture !== 'object' || Array.isArray(kase.mapEntryFixture))) {
    errors.push(`case "${kase.id}": mapEntryFixture must be null or a plain object, got ${JSON.stringify(kase.mapEntryFixture)}`)
  }
  if (!kase.family || typeof kase.family !== 'string') {
    errors.push(`case "${kase.id}": missing a string family label`)
  }
  validateExpectedShape(kase, errors)
}

function validateDuplicateIds(cases, errors) {
  const seen = new Set()
  for (const kase of cases) {
    if (typeof kase?.id !== 'string') continue
    if (seen.has(kase.id)) errors.push(`duplicate case id "${kase.id}"`)
    seen.add(kase.id)
  }
}

function validateRequiredThrowsCoverage(cases, errors) {
  const declaredThrows = new Set(
    cases.filter((k) => k?.expected?.throws === true).map((k) => k.declaration),
  )
  for (const required of REQUIRED_THROWS_DECLARATIONS) {
    if (!declaredThrows.has(required)) {
      errors.push(`missing required verbatim false-positive case (must be present with expected:{throws:true}): ${JSON.stringify(required)}`)
    }
  }
}

export function validateCases(cases) {
  if (!Array.isArray(cases)) return { ok: false, errors: ['cases.json "cases" must be an array'] }

  const errors = []
  if (cases.length < MIN_CASES) errors.push(`only ${cases.length} cases loaded, minimum is ${MIN_CASES}`)
  validateDuplicateIds(cases, errors)
  for (const kase of cases) validateOneCase(kase, errors)
  validateRequiredThrowsCoverage(cases, errors)

  return { ok: errors.length === 0, errors }
}
