import { authoritativeInstant, authoritativeObservation } from './proof-time.mjs'

const clippedInterval = (claim, day) => {
  const start = Date.parse(claim.window?.start)
  const end = Date.parse(claim.window?.end)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return null
  const clipped = { start: Math.max(start, day.start), end: Math.min(end, day.end) }
  return clipped.start < clipped.end ? clipped : null
}

const atomicSegments = (claims, day) => {
  const boundaries = claims.flatMap(claim => {
    const span = clippedInterval(claim, day)
    return span ? [span.start, span.end] : []
  })
  const points = [...new Set([day.start, day.end, ...boundaries])].sort((a, b) => a - b)
  return points.slice(0, -1).map((start, index) => ({ start, end: points[index + 1] }))
    .filter(segment => segment.start < segment.end)
}

const covers = (claim, segment, day) => {
  const span = clippedInterval(claim, day)
  return span && span.start <= segment.start && span.end >= segment.end
}

function latestCohort(claims) {
  if (!claims.length) return { kind: 'uncovered', claims: [] }
  if (claims.some(claim => authoritativeObservation(claim) == null)) {
    return { kind: 'ambiguous-observation', claims }
  }
  const newest = Math.max(...claims.map(authoritativeObservation))
  return { kind: 'latest', claims: claims.filter(claim => authoritativeObservation(claim) === newest) }
}

const selectedSegments = (claims, day) => atomicSegments(claims, day).map(segment => ({
  ...segment,
  selection: latestCohort(claims.filter(claim => covers(claim, segment, day))),
}))

const sharedCutoffs = (segments, isComplete) => {
  const candidates = segments.map(segment => segment.selection.claims
    .filter(isComplete).map(claim => authoritativeInstant(claim.knowledgeCutoff)))
  if (candidates.some(values => values.length === 0)) return []
  return [...new Set(candidates[0])].filter(cutoff => candidates.every(values => values.includes(cutoff)))
    .sort((a, b) => a - b)
}

const proofForCutoff = (segments, cutoff, isComplete) => {
  const claims = segments.flatMap(segment => segment.selection.claims
    .filter(claim => isComplete(claim) && authoritativeInstant(claim.knowledgeCutoff) === cutoff))
  const keyed = claims.map(claim => [JSON.stringify([
    claim.sourceId, claim.observedAt, claim.knowledgeCutoff, claim.window, claim.proofRefs,
  ]), claim]).sort(([a], [b]) => a.localeCompare(b))
  return [...new Map(keyed).values()]
}

const representativeCutoff = claims => claims.map(claim => claim.knowledgeCutoff).sort().at(0)

function evaluate(claims, day, isComplete) {
  const segments = selectedSegments(claims, day)
  if (segments.some(segment => segment.selection.kind === 'ambiguous-observation')) {
    return { status: 'partial', reason: 'COVERAGE_OBSERVATION_AMBIGUOUS' }
  }
  if (segments.some(segment => segment.selection.kind === 'latest' &&
    segment.selection.claims.some(claim => !isComplete(claim)))) {
    return { status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL' }
  }
  const cutoffs = sharedCutoffs(segments, isComplete)
  if (!cutoffs.length) return { status: 'partial', reason: 'COVERAGE_INTERVAL_GAP' }
  const cutoffInstant = cutoffs.at(-1)
  const claimsForCutoff = proofForCutoff(segments, cutoffInstant, isComplete)
  return { status: 'complete', cutoff: representativeCutoff(claimsForCutoff),
    cutoffInstant, claims: claimsForCutoff }
}

function historicalCutoff(claims, day, isComplete) {
  const observations = [...new Set(claims.map(authoritativeObservation).filter(value => value != null))]
    .sort((a, b) => a - b)
  const witnesses = observations.map(observedAt => evaluate(claims.filter(claim => {
    const instant = authoritativeObservation(claim)
    return instant != null && instant <= observedAt
  }), day, isComplete))
    .filter(result => result.status === 'complete')
  return witnesses.sort((a, b) => a.cutoffInstant - b.cutoffInstant ||
    a.cutoff.localeCompare(b.cutoff)).at(-1)?.cutoff ?? null
}

export function selectCoverageIntervals(claims, day, isComplete) {
  const current = evaluate(claims, day, isComplete)
  if (current.status === 'complete') return current
  return { ...current, lastComplete: historicalCutoff(claims, day, isComplete) }
}
