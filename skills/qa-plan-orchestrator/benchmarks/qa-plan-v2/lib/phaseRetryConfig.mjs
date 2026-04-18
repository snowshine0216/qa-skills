export const PHASE_RETRY_LIMITS = new Map([
  ['phase4a', 5],
  ['phase4b', 3],
  ['phase5a', 3],
  ['phase5b', 3],
  ['phase6', 3],
  ['phase3', 1],
  ['phase7', 1],
])

let cachedGlobalOverride = null

export function getPhaseMaxRounds(phaseId) {
  if (cachedGlobalOverride === null) {
    const envRaw = process.env.MAX_PHASE_ROUNDS
    if (envRaw === undefined || envRaw === '') {
      cachedGlobalOverride = false
    } else {
      const raw = Number(envRaw)
      cachedGlobalOverride = Number.isFinite(raw) ? Math.max(1, Math.min(5, Math.floor(raw))) : false
    }
  }

  if (cachedGlobalOverride !== false) {
    return cachedGlobalOverride
  }

  return PHASE_RETRY_LIMITS.get(phaseId) ?? 1
}

export function __resetPhaseRetryCache() {
  cachedGlobalOverride = null
}
