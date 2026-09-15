import { nonempty, parseViewPlanLink } from './identity.mjs'
import { planHref } from './complaint.mjs'

export function collectExactKeys(complaint = {}) {
  const keys = []
  const add = (value) => {
    const key = nonempty(value)
    if (key && !keys.includes(key)) keys.push(key)
  }
  add(complaint.featureKey)
  add(complaint.changeKey)
  for (const key of complaint.qaKeys ?? []) add(key)
  for (const link of complaint.planLinks ?? []) {
    const parsed = parseViewPlanLink(planHref(link))
    if (parsed) add(parsed.key)
  }
  return keys
}

export function expandSearchKeys({
  exactKeys = [],
  predecessors = [],
  sharedSuites = [],
  limits,
}) {
  if (exactKeys.length > 0) {
    return {
      scope: 'exact-key',
      keys: exactKeys.slice(0, limits.maxKeys),
      complete: exactKeys.length <= limits.maxKeys,
      nextLookup: exactKeys.length > limits.maxKeys ? exactKeys[limits.maxKeys] : null,
    }
  }
  if (predecessors.length > 0) {
    return {
      scope: 'predecessor',
      keys: predecessors.slice(0, limits.maxKeys),
      complete: predecessors.length <= limits.maxKeys,
      nextLookup: predecessors.length > limits.maxKeys ? predecessors[limits.maxKeys] : null,
    }
  }
  if (sharedSuites.length > 0) {
    return {
      scope: 'shared-suite',
      keys: sharedSuites.slice(0, limits.maxKeys),
      complete: sharedSuites.length <= limits.maxKeys,
      nextLookup: sharedSuites.length > limits.maxKeys ? sharedSuites[limits.maxKeys] : null,
    }
  }
  return { scope: 'exact-key', keys: [], complete: true, nextLookup: null }
}

export function buildSearchRecord({ scope, complete, limits, nextLookup = null }) {
  return {
    scope,
    complete,
    limits: {
      maxKeys: limits.maxKeys,
      maxRuns: limits.maxRuns,
      maxFolders: limits.maxFolders,
      maxContentReads: limits.maxContentReads ?? limits.maxRuns,
    },
    nextLookup,
  }
}

export function exhaustedSearch({ limits, nextLookup, reason }) {
  return {
    ...buildSearchRecord({
      scope: 'exhausted',
      complete: false,
      limits,
      nextLookup,
    }),
    reason,
  }
}
