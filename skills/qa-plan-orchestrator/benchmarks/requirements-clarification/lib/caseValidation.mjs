const ASKED_KINDS = Object.freeze(['contradictory_evidence', 'requirement_gap'])

export const SHIPPED_FAMILIES = Object.freeze([
  'clear-source-closed',
  'requirement-gap-core',
  'contradictory-evidence',
  'observation-cannot-close',
  'extra-implication',
  'in-menu-applicability',
  'non-blocking-kinds',
  'unconfirmed-provisional',
  'inline-one',
  'workbook-many',
  'partial-open',
  'unknown-reject-invalid',
  'vacated-sibling',
  'stale-rearm',
  'tamper-wrong-round',
  'recapture-fail-restore',
  'phase-order-after-2.5',
  'reask',
  'zero-question-closure',
  'covering-trace',
  'overlay-out-of-scope',
  'simplified-no-exec-contract',
  'legacy-absence',
  'present-invalid-never-fallback',
  'execution-mode-off-still-clarifies',
])

export const REQUIRED_PINS = Object.freeze([
  { pin: 'still-shows', family: 'requirement-gap-core' },
  { pin: 'observation-cannot-close' },
  { pin: 'extra-implication-drop' },
  { pin: 'tamper-wrong-round' },
  { pin: 'zero-question-closure' },
  { pin: 'present-invalid-never-fallback' },
])

function isSortedUnique(values) {
  return values.every((value, index) => {
    if (typeof value !== 'string' || value.length === 0) return false
    if (index === 0) return true
    return values[index - 1] < value
  })
}

function validateExpected(kase, errors) {
  const expected = kase.expected
  if (!expected || typeof expected !== 'object' || Array.isArray(expected)) {
    errors.push(`case "${kase.id}": expected must be an object`)
    return
  }
  if (typeof expected.proceed !== 'boolean') {
    errors.push(`case "${kase.id}": expected.proceed must be a boolean`)
  }
  if (!Number.isInteger(expected.item_count) || expected.item_count < 0) {
    errors.push(`case "${kase.id}": expected.item_count must be a non-negative integer`)
  }
  if (!Array.isArray(expected.asked_kinds) || !isSortedUnique(expected.asked_kinds)) {
    errors.push(`case "${kase.id}": expected.asked_kinds must be sorted unique strings`)
  } else if (expected.asked_kinds.some((kind) => !ASKED_KINDS.includes(kind))) {
    errors.push(`case "${kase.id}": expected.asked_kinds must be requirement_gap or contradictory_evidence`)
  }
  if (!Array.isArray(expected.asked_properties) || !isSortedUnique(expected.asked_properties)) {
    errors.push(`case "${kase.id}": expected.asked_properties must be sorted unique strings`)
  }
}

function validateOneCase(kase, errors) {
  if (!kase || typeof kase.id !== 'string' || !kase.id) {
    errors.push(`case is missing a string id: ${JSON.stringify(kase)}`)
    return
  }
  if (!SHIPPED_FAMILIES.includes(kase.family)) {
    errors.push(`case "${kase.id}": family "${kase.family}" is not a shipped family`)
  }
  if (!kase.input || typeof kase.input !== 'object' || !Array.isArray(kase.input.proposals)) {
    errors.push(`case "${kase.id}": input.proposals must be an array`)
  }
  validateExpected(kase, errors)
}

function validateDuplicateIds(cases, errors) {
  const seen = new Set()
  for (const kase of cases) {
    if (typeof kase?.id !== 'string') continue
    if (seen.has(kase.id)) errors.push(`duplicate case id "${kase.id}"`)
    seen.add(kase.id)
  }
}

function validateFamilyCoverage(cases, errors) {
  const present = new Set(cases.map((kase) => kase.family))
  for (const family of SHIPPED_FAMILIES) {
    if (!present.has(family)) errors.push(`missing shipped family "${family}" (vacuous pending rows are forbidden)`)
  }
}

function validateRequiredPins(cases, errors) {
  for (const required of REQUIRED_PINS) {
    const hit = cases.some((kase) => (
      kase?.pin === required.pin && (!required.family || kase.family === required.family)
    ))
    if (!hit) {
      const where = required.family ? ` in family "${required.family}"` : ''
      errors.push(`missing required pin "${required.pin}"${where}`)
    }
  }
}

export function validateCases(cases) {
  if (!Array.isArray(cases)) return { ok: false, errors: ['cases.json "cases" must be an array'] }
  const errors = []
  validateDuplicateIds(cases, errors)
  validateFamilyCoverage(cases, errors)
  validateRequiredPins(cases, errors)
  for (const kase of cases) validateOneCase(kase, errors)
  return { ok: errors.length === 0, errors }
}
