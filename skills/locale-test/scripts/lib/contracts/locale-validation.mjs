export const SCENARIO1_VALIDATION_CHECK_NAMES = Object.freeze([
  'Prompt 3 element list datetime format',
  'Filter panel datetime format',
  'Result grid datetime format',
  'Result grid number format',
  'First row date value (grid 1)',
  'First row date value (grid 2)',
  'First row cost value',
  'Reprompt completed',
  'Reprompt first row date value',
  'Reprompt first row cost value',
  'Library home UI strings',
  'Prompt dialog UI strings',
  'Dashboard page UI strings',
  'Server error message language',
])

export const SCENARIO2_VALIDATION_CHECK_NAMES = Object.freeze([
  'Library home UI language',
  'Dashboard authoring UI language',
  'Dashboard Day filter date format',
  'Dashboard date picker UI language',
  'Dashboard date picker value format',
  'Dashboard Cost number format',
  'Dashboard grid 1 datetime format',
  'Dashboard grid 1 number format',
  'Dashboard grid 2 datetime format',
  'Report view UI language',
  'Report grid datetime format',
  'Report grid number format',
  'Report editor UI language',
  'Report Filter panel UI language',
  'Report Filter panel metric number format',
  'Report Format panel UI language',
  'Report Theme panel UI language',
  'Report prompt UI language',
  'Report prompt date format',
  'Report prompt default number value',
  'Report result grid datetime format',
  'Report result grid number format',
  'Library Favorite blade UI language',
  'Library Recent blade UI language',
  'Library Snapshots blade UI language',
  'Library Bookmarks blade UI language',
  'Library Insights blade UI language',
  'Library Subscriptions blade UI language',
  'Library Cards blade UI language',
  'Library Browse Folders blade UI language',
  'Dashboard bookmark toolbar UI language',
  'Dashboard bookmark datetime format',
  'Dashboard Share toolbar UI language',
  'Returned to Library home',
])

export const LOCALE_VALIDATION_SCENARIOS = Object.freeze({
  scenario1: Object.freeze({ label: 'Scenario 1', checkNames: SCENARIO1_VALIDATION_CHECK_NAMES }),
  scenario2: Object.freeze({ label: 'Scenario 2', checkNames: SCENARIO2_VALIDATION_CHECK_NAMES }),
})

function assertCondition(condition, message) {
  if (!condition) throw new Error(message)
}

function normalizeLegacyStatus(check, description, index) {
  assertCondition(
    check.status === 'passed' || check.status === 'failed',
    `${description} check ${index} status must be passed or failed`,
  )
  return check.status === 'passed'
}

function normalizeCheckPassed(check, scenario, description, index) {
  if (scenario !== 'scenario1' && Object.hasOwn(check, 'status')) {
    throw new Error(`${description} check ${index} status is not supported`)
  }
  if (Object.hasOwn(check, 'passed')) {
    assertCondition(typeof check.passed === 'boolean', `${description} check ${index} passed must be a boolean`)
    if (scenario === 'scenario1' && Object.hasOwn(check, 'status')) {
      const legacyPassed = normalizeLegacyStatus(check, description, index)
      assertCondition(legacyPassed === check.passed, `${description} check ${index} passed and status must agree`)
    }
    return check.passed
  }
  if (scenario === 'scenario1') return normalizeLegacyStatus(check, description, index)
  throw new Error(`${description} check ${index} passed must be a boolean`)
}

function normalizeCheck(check, expectedName, scenario, description, zeroBasedIndex) {
  const index = zeroBasedIndex + 1
  assertCondition(check && typeof check === 'object' && !Array.isArray(check), `${description} check ${index} must be an object`)
  assertCondition(check.name === expectedName, `${description} check ${index} must be named "${expectedName}"`)
  assertCondition(
    typeof check.detail === 'string' && check.detail.trim().length > 0,
    `${description} check ${index} detail must be a non-empty string`,
  )
  const passed = normalizeCheckPassed(check, scenario, description, index)
  const { status: _legacyStatus, ...withoutLegacyStatus } = check
  return { ...withoutLegacyStatus, passed, detail: check.detail.trim() }
}

/** Pure: validate and normalize one locale validation artifact. */
export function normalizeLocaleValidationArtifact({ validation, scenario, description }) {
  const contract = LOCALE_VALIDATION_SCENARIOS[scenario]
  assertCondition(contract, `Unknown locale validation scenario: ${scenario}`)
  const context = description ?? `${contract.label} validation`
  assertCondition(validation && typeof validation === 'object' && !Array.isArray(validation), `${context} must be an object`)
  assertCondition(Array.isArray(validation.checks), `${context} checks must be an array`)
  assertCondition(
    validation.checks.length === contract.checkNames.length,
    `${context} must contain exactly ${contract.checkNames.length} checks; found ${validation.checks.length}`,
  )
  assertCondition(typeof validation.passed === 'boolean', `${context} passed must be a boolean`)
  assertCondition(
    Array.isArray(validation.findings) && validation.findings.every(finding => typeof finding === 'string'),
    `${context} findings must be an array of strings`,
  )
  const checks = validation.checks.map((check, index) => (
    normalizeCheck(check, contract.checkNames[index], scenario, context, index)
  ))
  assertCondition(
    validation.passed === checks.every(check => check.passed),
    `${context} passed must equal whether every check passed`,
  )
  return { ...validation, checks, findings: [...validation.findings] }
}
