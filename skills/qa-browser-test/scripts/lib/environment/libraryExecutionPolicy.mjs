// Recorded on new Library runs; absence keeps historical run behavior.
export const REQUIRED_LIBRARY_POLICY = 'required-five-ai-admin-v1'
export const REQUIRED_LIBRARY_LANES = Object.freeze([1, 2, 3, 4, 5])
export const requiredLibraryUser = (lane) => `ai-admin-${lane}`
export const hasRequiredLibraryPolicy = (env = {}) => (
  env?.library_execution_policy === REQUIRED_LIBRARY_POLICY
  || env?.QA_LIBRARY_EXECUTION_POLICY === REQUIRED_LIBRARY_POLICY
)
const blank = (value) => value == null || String(value).trim() === ''

export function librarySetupBlocked(reason) {
  return Object.assign(new Error(`SETUP_BLOCKED: ${reason.code}; ${reason.detail ?? 'required Library pool unavailable'}`), {
    code: 'SETUP_BLOCKED', reason,
  })
}

export function assertRequiredLibraryCount(env, count = 5) {
  if (!hasRequiredLibraryPolicy(env)) return
  const serial = /^(false|0|no|off)$/i.test(String(env.QA_BROWSER_PARALLEL ?? '').trim())
  const override = env.QA_BROWSER_LANES
  if (serial || count !== 5 || (!blank(override) && String(override).trim() !== '5')) {
    throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_LANE_COUNT', detail: 'require five lanes; remove conflicting QA_BROWSER_PARALLEL / QA_BROWSER_LANES overrides' })
  }
}

export function requiredLibraryAccounts(env, count) {
  try { assertRequiredLibraryCount(env, count) } catch (error) {
    return { mode: 'setup-blocked', reason: error.reason }
  }
  const missing = REQUIRED_LIBRARY_LANES.flatMap((lane) => ['USER', 'PASS']
    .map((kind) => `QA_LANE_${lane}_${kind}`).filter((key) => blank(env[key])))
  if (missing.length > 0) return { mode: 'setup-blocked', reason: { code: 'LANE_ACCOUNTS_MISSING', detail: missing.join(', ') } }
  const mismatched = REQUIRED_LIBRARY_LANES.filter((lane) => env[`QA_LANE_${lane}_USER`] !== requiredLibraryUser(lane))
  if (mismatched.length > 0) return { mode: 'setup-blocked', reason: {
    code: 'REQUIRED_LIBRARY_ACCOUNT_MAPPING', detail: mismatched.map((lane) => `QA_LANE_${lane}_USER must be ${requiredLibraryUser(lane)}`).join(', '),
  } }
  return { mode: 'parallel', lanes: REQUIRED_LIBRARY_LANES.map((lane) => ({
    lane, user: requiredLibraryUser(lane), passVar: `QA_LANE_${lane}_PASS`,
  })) }
}

export function assertRequiredLibraryAuthentication(authentication) {
  const complete = authentication?.mode === 'parallel' && authentication.lanes?.length === 5 && REQUIRED_LIBRARY_LANES.every((expected) => {
    const rows = authentication.lanes?.filter((row) => row.lane === expected) ?? []
    return rows.length === 1 && rows[0].status === 'authed' && rows[0].user === requiredLibraryUser(expected)
  })
  if (!complete) throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_AUTHENTICATION', detail: 'all five named lane accounts must authenticate before any scenario launch' })
}

export function laneForLibraryScenario(sourceId) {
  const match = /^scenario-(\d+)$/.exec(sourceId ?? '')
  const number = match ? Number(match[1]) : NaN
  if (!Number.isSafeInteger(number) || number < 1) {
    throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_SCENARIO_ID_INVALID', detail: 'assigned lane requires a positive scenario-NN source identity' })
  }
  return ((number - 1) % 5) + 1
}

// Carry effective policy and endpoint to dispatch consumers without exporting runtime secrets.
export function requiredLibraryRuntimeEnvironment(env, runtimeConfig = {}) {
  const combined = { ...runtimeConfig, ...env }
  if (!hasRequiredLibraryPolicy(combined)) return env
  const url = combined.envs?.library?.urls?.default || combined.QA_LIBRARY_DEFAULT_URL || combined.QA_APP_URL || combined.url
  return { ...env, QA_LIBRARY_EXECUTION_POLICY: REQUIRED_LIBRARY_POLICY, QA_APP_URL: url }
}
