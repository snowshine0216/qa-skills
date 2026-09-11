// Pure: observed prompt/filter chips vs the required initial state. Recovery is
// only Filter Data Remove All Filters, and only when that preserves an unfiltered
// saved-object oracle — never when the consumer must see a producer view-filter.

export const RECOVERY_REMOVE_ALL_FILTERS = 'remove_all_filters'

function chipsOf(state) {
  return [...new Set((state?.viewFilterChips ?? state?.filterChips ?? []).map(String))].sort()
}

function stateMatches(observed, required) {
  if (JSON.stringify(chipsOf(observed)) !== JSON.stringify(chipsOf(required))) return false
  if (required?.promptAnswers == null && observed?.promptAnswers == null) return true
  return JSON.stringify(observed?.promptAnswers ?? null) === JSON.stringify(required?.promptAnswers ?? null)
}

function allowedRecovery({ observed, required, requirement, oracle }) {
  if (requirement === 'retained_live_instance') return null
  if (oracle !== 'unfiltered_saved_object') return null
  const leftover = chipsOf(observed).length > 0 && chipsOf(required).length === 0
  return leftover ? RECOVERY_REMOVE_ALL_FILTERS : null
}

export function checkInitialState({ observed, required, requirement, oracle } = {}) {
  if (stateMatches(observed, required)) return { ok: true, recovery: null }
  return { ok: false, recovery: allowedRecovery({ observed, required, requirement, oracle }) }
}
