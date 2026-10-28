const parsedInstant = value => typeof value === 'string' && Number.isFinite(Date.parse(value))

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
  if (claims.some(claim => !parsedInstant(claim.observedAt))) {
    return { kind: 'ambiguous-observation', claims }
  }
  const newest = Math.max(...claims.map(claim => Date.parse(claim.observedAt)))
  return { kind: 'latest', claims: claims.filter(claim => Date.parse(claim.observedAt) === newest) }
}

const selectedSegments = (claims, day) => atomicSegments(claims, day).map(segment => ({
  ...segment,
  selection: latestCohort(claims.filter(claim => covers(claim, segment, day))),
}))

const sharedCutoffs = (segments, isComplete) => {
  const candidates = segments.map(segment => segment.selection.claims
    .filter(isComplete).map(claim => claim.knowledgeCutoff))
  if (candidates.some(values => values.length === 0)) return []
  return [...new Set(candidates[0])].filter(cutoff => candidates.every(values => values.includes(cutoff)))
    .sort()
}

const proofForCutoff = (segments, cutoff, isComplete) => {
  const claims = segments.flatMap(segment => segment.selection.claims
    .filter(claim => isComplete(claim) && claim.knowledgeCutoff === cutoff))
  return [...new Map(claims.map(claim => [JSON.stringify([
    claim.sourceId, claim.observedAt, claim.knowledgeCutoff, claim.window, claim.proofRefs,
  ]), claim])).values()]
}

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
  const cutoff = cutoffs.at(-1)
  return { status: 'complete', cutoff, claims: proofForCutoff(segments, cutoff, isComplete) }
}

function historicalCutoff(claims, day, isComplete) {
  const observations = [...new Set(claims.filter(claim => parsedInstant(claim.observedAt))
    .map(claim => claim.observedAt))].sort((a, b) => Date.parse(a) - Date.parse(b))
  const witnesses = observations.map(observedAt => evaluate(claims.filter(claim =>
    parsedInstant(claim.observedAt) && Date.parse(claim.observedAt) <= Date.parse(observedAt)), day, isComplete))
    .filter(result => result.status === 'complete')
  return witnesses.map(result => result.cutoff).sort().at(-1) ?? null
}

export function selectCoverageIntervals(claims, day, isComplete) {
  const current = evaluate(claims, day, isComplete)
  if (current.status === 'complete') return current
  return { ...current, lastComplete: historicalCutoff(claims, day, isComplete) }
}
