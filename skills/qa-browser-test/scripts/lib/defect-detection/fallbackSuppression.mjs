import { computeFingerprint } from './defectFingerprint.mjs'

export const FALLBACK_KINDS = Object.freeze([
  'fallback_succeeded',
  'subsequent_operation_succeeded',
])

export function hasSuccessfulFallbackCorrelation({
  fingerprint,
  unitId,
  attemptId,
  correlations = [],
} = {}) {
  if (!fingerprint || unitId == null || attemptId == null) return false
  return correlations.some((entry) =>
    entry?.fingerprint === fingerprint
    && entry.unitId === unitId
    && entry.attemptId === attemptId
    && FALLBACK_KINDS.includes(entry.kind))
}

export function partitionByFallbackSuppression(candidates = [], correlations = []) {
  const surviving = []
  const suppressed = []
  for (const candidate of candidates) {
    const attemptIds = candidate.attemptIds
      ?? (candidate.attemptId == null ? [] : [candidate.attemptId])
    const correlated = attemptIds.length > 0 && attemptIds.every((attemptId) =>
      hasSuccessfulFallbackCorrelation({
        fingerprint: candidate.fingerprint,
        unitId: candidate.unitId,
        attemptId,
        correlations,
      }))
    if (correlated) suppressed.push(candidate)
    else surviving.push(candidate)
  }
  return { surviving, suppressed }
}

function fingerprintOf(entry) {
  if (typeof entry?.fingerprint === 'string' && entry.fingerprint) return entry.fingerprint
  const signal = entry?.signal
  if (!signal || typeof signal !== 'object') return null
  const channel = signal.channel ?? entry.source
  if (!channel) return null
  return computeFingerprint({ source: channel, signal: { ...signal, channel } })
}

function kindOf(entry) {
  if (FALLBACK_KINDS.includes(entry?.kind)) return entry.kind
  if (FALLBACK_KINDS.includes(entry?.outcome)) return entry.outcome
  return null
}

export function correlationsFromResult(result, { unitId, attemptId } = {}) {
  const listed = [
    ...(Array.isArray(result?.successful_fallbacks) ? result.successful_fallbacks : []),
    ...(Array.isArray(result?.successful_operations) ? result.successful_operations : []),
  ]
  return listed.flatMap((entry) => {
    const kind = kindOf(entry)
    const fingerprint = fingerprintOf(entry)
    if (!kind || !fingerprint) return []
    return [{
      fingerprint,
      unitId: entry.unitId ?? unitId,
      attemptId: entry.attemptId ?? attemptId,
      kind,
    }]
  })
}
