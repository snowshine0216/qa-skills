import { loadDotenv, mergeConfig, requireConfig } from '../../../../../lib/env.mjs'

// Public named slots are available only to the human-plan renderer. Named
// passwords deliberately stay outside this lane-only credential projection.
function declaredLibrarySlots(envInfo, config) {
  const configured = Object.entries(config).reduce((slots, [key, value]) => {
    const match = /^QA_LIBRARY_([A-Z0-9_]+)_(URL|USER)$/.exec(key)
    if (!match) return slots
    const name = match[1].toLowerCase()
    return match[2] === 'URL'
      ? { ...slots, urls: { ...slots.urls, [name]: value } }
      : { ...slots, users: { ...slots.users, [name]: { user: value } } }
  }, { urls: {}, users: {} })
  return { urls: { ...configured.urls, ...envInfo.envs?.library?.urls },
    users: { ...configured.users, ...envInfo.envs?.library?.users } }
}

// Pure: a separate display object, never merged into environment.json or task state.
function displayValue(config, key) {
  const value = String(requireConfig(config, key))
  if (/[\r\n|]/.test(value)) throw new Error(`PLAN_ACCESS_VALUE_INVALID: ${key}`)
  return value
}

export function buildPlanAccessContext({ envInfo = {}, config }) {
  const configuredUrl = envInfo.envs?.library?.urls?.default || config.QA_LIBRARY_DEFAULT_URL || config.QA_APP_URL || envInfo.url
  const url = displayValue({ QA_LIBRARY_DEFAULT_URL: configuredUrl }, 'QA_LIBRARY_DEFAULT_URL')
  const lanes = [1, 2, 3, 4, 5].map((laneId) => ({
    laneId,
    user: displayValue(config, `QA_LANE_${laneId}_USER`),
    password: displayValue(config, `QA_LANE_${laneId}_PASS`),
  }))
  if (lanes.some((lane) => lane.user !== `ai-admin-${lane.laneId}`)) {
    throw new Error('PLAN_ACCESS_ACCOUNT_MISMATCH: configure QA_LANE_1_USER through QA_LANE_5_USER')
  }
  return { library: { url, lanes, declaredSlots: declaredLibrarySlots(envInfo, config) } }
}

// I/O boundary: use the shared primary-checkout configuration loader.
export function resolvePlanAccessContext(envInfo, { env = process.env, root, dotenvPath = '.env' } = {}) {
  const config = mergeConfig(env, loadDotenv(dotenvPath, { root }))
  return buildPlanAccessContext({ envInfo, config })
}
