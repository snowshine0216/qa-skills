const POPULATION = 'rtt-authoritative-verification-events'
const CAPTURE_CONTRACTS = {
  'qa-plans': { stream: 'feature-testing', populationKey: 'feature-testing-execution-runs',
    parameterVersion: 'qa-plans-runs/v1' },
  'ai-verify-pass': { stream: 'rtt', populationKey: POPULATION, parameterVersion: 'ai-verify-pass-query/v1' },
  'ai-verify-failed': { stream: 'rtt', populationKey: POPULATION, parameterVersion: 'ai-verify-failed-query/v1' },
  'ai-verify-blocked': { stream: 'rtt', populationKey: POPULATION, parameterVersion: 'ai-verify-blocked-query/v1' },
}

const diagnostic = (code, action) => ({ code, action })
const instant = value => typeof value === 'string' && Number.isFinite(Date.parse(value))

function captureClaim(receipt, knowledgeCutoff) {
  const contract = CAPTURE_CONTRACTS[receipt.sourceId]
  if (!contract || receipt.parameterVersion !== contract.parameterVersion) return null
  if (!instant(receipt.observedAt) || !instant(knowledgeCutoff) ||
    !/^[a-f0-9]{64}$/.test(receipt.hash ?? '') || !receipt.path) return null
  return { stream: contract.stream, populationKey: contract.populationKey,
    read: receipt.read, historicalCoverage: receipt.historicalCoverage,
    window: receipt.window, observedAt: new Date(receipt.observedAt).toISOString(),
    knowledgeCutoff: new Date(knowledgeCutoff).toISOString(),
    proofRefs: [{ path: receipt.path, sha256: receipt.hash }], gaps: receipt.gaps ?? [],
    sourceDefinition: { sourceId: receipt.sourceId, parameterVersion: receipt.parameterVersion,
      temporalCapability: receipt.temporalCapability ?? null, query: receipt.query ?? null,
      fieldsRequested: receipt.fieldsRequested ?? [] } }
}

function normalizedCapture(source) {
  if (source.type !== 'capture-receipt' || source.capture?.schema !== 'qa-progress-history-window/v1') return null
  const receipts = source.capture.receipts ?? []
  const claims = receipts.map(receipt => captureClaim(receipt, source.capture.knowledgeCutoff)).filter(Boolean)
  const diagnostics = claims.map(claim => claim.historicalCoverage === 'complete' ? null :
    diagnostic('historical-population-partial',
      'Supply authoritative history for the retained source definition; retain unknown totals.')).filter(Boolean)
  if (!claims.length) diagnostics.push(diagnostic('coverage-contract-unrecognized',
    'Retain the verified receipt, but do not infer a metric population from an unknown source definition.'))
  return { schema: 'qa-progress-calendar-coverage/v1', claims, diagnostics }
}

export function normalizeSourceCoverage(source) {
  const capture = normalizedCapture(source)
  if (capture) return capture
  const hasCoverage = source.coverage != null || source.window != null
  const diagnostics = hasCoverage
    ? [diagnostic('historical-population-unproven',
      'Supply a recognized exhaustive population contract and authoritative history.')]
    : [diagnostic('coverage-contract-unrecognized',
      'Supply source coverage for the metric population and selected interval.')]
  return { schema: 'qa-progress-calendar-coverage/v1', claims: [], diagnostics }
}

function interval(claim) {
  const window = claim?.window
  if (!instant(window?.start) || !instant(window?.end) ||
    Date.parse(window.start) >= Date.parse(window.end)) return null
  return { start: Date.parse(window.start), end: Date.parse(window.end) }
}

function completeClaim(claim) {
  const span = interval(claim)
  if (!span || claim.read !== 'complete' || claim.historicalCoverage !== 'complete') return false
  if (claim.window.bounds !== '[start,end)' || claim.window.timeZone !== 'Asia/Shanghai') return false
  if (!instant(claim.observedAt) || !instant(claim.knowledgeCutoff)) return false
  const observed = Date.parse(claim.observedAt)
  if (span.end > observed || observed > Date.parse(claim.knowledgeCutoff)) return false
  if (!Array.isArray(claim.proofRefs) || !claim.proofRefs.length) return false
  if (claim.proofRefs.some(ref => !ref?.path || !/^[a-f0-9]{64}$/.test(ref.sha256 ?? ''))) return false
  return Array.isArray(claim.gaps) && claim.gaps.length === 0
}

function coversDay(claims, day) {
  const segments = claims.map(interval).filter(Boolean)
    .map(span => ({ start: Math.max(span.start, day.start), end: Math.min(span.end, day.end) }))
    .filter(span => span.start < span.end).sort((a, b) => a.start - b.start)
  const end = segments.reduce((covered, span) => span.start <= covered ? Math.max(covered, span.end) : covered,
    day.start)
  return end >= day.end
}

function retainedClaims(sources, stream, populationKey) {
  return sources.flatMap(source => source.coverage?.schema === 'qa-progress-calendar-coverage/v1'
    ? (source.coverage.claims ?? []).filter(claim => claim.stream === stream &&
      claim.populationKey === populationKey).map(claim => ({ ...claim, sourceId: source.id }))
    : [])
}

const overlaps = (claim, day) => {
  const span = interval(claim)
  return span && span.start < day.end && span.end > day.start
}

function lastComplete(claims, day) {
  const complete = claims.filter(completeClaim)
  const byCutoff = Map.groupBy(complete, claim => claim.knowledgeCutoff)
  return [...byCutoff.entries()].filter(([, group]) => coversDay(group, day))
    .map(([knowledgeCutoff]) => knowledgeCutoff).sort().at(-1) ?? null
}

export function coverageForDay(sources, day, { stream = 'rtt', populationKey = POPULATION } = {}) {
  const relevant = retainedClaims(sources, stream, populationKey).filter(claim => overlaps(claim, day))
  if (!relevant.length) return { status: 'unknown', reason: 'COVERAGE_UNPROVEN', proof: [] }
  if (relevant.some(claim => !instant(claim.observedAt))) {
    return { status: 'partial', reason: 'COVERAGE_OBSERVATION_AMBIGUOUS', proof: [] }
  }
  const newest = Math.max(...relevant.map(claim => Date.parse(claim.observedAt)))
  const current = relevant.filter(claim => Date.parse(claim.observedAt) === newest)
  const previous = lastComplete(relevant.filter(claim => Date.parse(claim.observedAt) < newest), day)
  if (current.some(claim => !completeClaim(claim))) {
    return { status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL', lastComplete: previous, proof: [] }
  }
  const byCutoff = Map.groupBy(current, claim => claim.knowledgeCutoff)
  const proven = [...byCutoff.values()].find(group => coversDay(group, day))
  if (!proven) return { status: 'partial', reason: 'COVERAGE_INTERVAL_GAP', lastComplete: previous, proof: [] }
  return { status: 'complete', reason: 'EXHAUSTIVE_POPULATION_PROVEN',
    proof: proven.map(claim => ({ sourceId: claim.sourceId, observedAt: claim.observedAt,
      knowledgeCutoff: claim.knowledgeCutoff, window: claim.window, proofRefs: claim.proofRefs })) }
}

export const rttPopulationKey = POPULATION
