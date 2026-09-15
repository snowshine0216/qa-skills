import { collectSources } from './collect.mjs'
import { isoNow, nonempty } from './identity.mjs'
import { assembleLookup, unknownRecord } from './lookupCompatibility.mjs'
import { sanitizeLookup } from './sanitize.mjs'
import { limitsFrom } from './schema.mjs'
import { collectExactKeys, expandSearchKeys } from './search.mjs'

const unique = (values) => [...new Set(values.filter(Boolean))]

function hasDiscoveryHint(complaint) {
  return Boolean(
    (complaint.planLinks ?? []).length
    || (complaint.qaKeys ?? []).length
    || (complaint.predecessors ?? []).length
    || (complaint.sharedSuites ?? []).length
    || complaint.confluence
    || complaint.xmind,
  )
}

export async function lookupHistoricalEvidence({
  complaint = {},
  cutoffAt,
  deps = {},
  budget = {},
} = {}) {
  const limits = limitsFrom({
    maxKeys: budget.maxKeys ?? budget.localLimits?.maxSourceKeys,
    maxRuns: budget.maxRuns ?? budget.localLimits?.maxRuns,
    maxFolders: budget.maxFolders ?? budget.localLimits?.maxFolders,
  })
  const names = complaint.customerNames ?? complaint.names ?? []
  const complaintKey = complaint.key ?? complaint.complaintKey ?? ''
  const exactKeys = collectExactKeys(complaint)
  if (!nonempty(complaint.featureKey) && exactKeys.length === 0 && !hasDiscoveryHint(complaint)) {
    return sanitizeLookup(unknownRecord({
      complaintKey, cutoffAt, limits, reason: 'missing-feature-id', nextAction: 'supply-feature-id',
    }), names)
  }
  const expansion = expandSearchKeys({
    exactKeys,
    predecessors: complaint.predecessors ?? [],
    sharedSuites: complaint.sharedSuites ?? [],
    limits,
  })
  const collected = await collectSources({
    complaint,
    cutoffAt,
    deps,
    limits,
    now: isoNow(deps.now),
    keys: unique([nonempty(complaint.featureKey), ...expansion.keys]),
    expansion,
  })
  return sanitizeLookup(await assembleLookup({
    complaint, cutoffAt, limits, collected, deps, complaintKey,
  }), names)
}

export { assembleLookup, finishLookup, adaptLookupV1, interpretLegacyLookup, unknownRecord } from './lookupCompatibility.mjs'
