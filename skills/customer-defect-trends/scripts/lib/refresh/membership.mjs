const unique = (keys) => [...new Set(keys ?? [])]

export function reconcileMembership({
  previousActiveKeys = [],
  previousInactiveKeys = [],
  currentKeys = [],
} = {}) {
  const activeKeys = unique(currentKeys)
  const currentSet = new Set(activeKeys)
  const previousInactive = unique(previousInactiveKeys)
  const seen = new Set()
  const inactive = []
  for (const key of [...unique(previousActiveKeys), ...previousInactive]) {
    if (currentSet.has(key) || seen.has(key)) continue
    seen.add(key)
    inactive.push({ key, reason: 'absent-from-current-query' })
  }
  return {
    activeKeys,
    inactive,
    reenteredKeys: previousInactive.filter((key) => currentSet.has(key)),
  }
}
