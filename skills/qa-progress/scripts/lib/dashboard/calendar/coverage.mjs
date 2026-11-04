import { selectCoverageIntervals } from './coverage-intervals.mjs'
import { authoritativeInstant, authoritativeObservation } from './proof-time.mjs'
import { coverageClaimInterval, qualifyCoverageClaim, validProofReference } from './coverage-proof.mjs'
import { rttLabelCoverage } from './rtt-coverage.mjs'

const POPULATION = 'rtt-authoritative-verification-events'
const CAPTURE_CONTRACTS = {
  'qa-plans': { stream: 'feature-testing', populationKey: 'feature-testing-execution-runs',
    parameterVersion: 'qa-plans-runs/v1', query: 'runs/*/test-results.md by Run: start in [periodStart, now)' },
  'ai-verify-pass': { stream: 'rtt', populationKey: 'rtt-current-pass-membership',
    parameterVersion: 'ai-verify-pass-query/v1',
    query: 'labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC' },
  'ai-verify-failed': { stream: 'rtt', populationKey: 'rtt-current-failed-membership',
    parameterVersion: 'ai-verify-failed-query/v1', query: 'labels = ai-verify-failed ORDER BY created ASC' },
  'ai-verify-blocked': { stream: 'rtt', populationKey: 'rtt-current-blocked-membership',
    parameterVersion: 'ai-verify-blocked-query/v1', query: 'labels = ai-verify-blocked ORDER BY created ASC' },
}

const diagnostic = (code, action) => ({ code, action })
const instant = value => authoritativeInstant(value) != null

function captureClaim(receipt, knowledgeCutoff) {
  if (receipt == null || typeof receipt !== 'object' || Array.isArray(receipt) ||
    typeof receipt.sourceId !== 'string' ||
    !Object.hasOwn(CAPTURE_CONTRACTS, receipt.sourceId)) return null
  const contract = CAPTURE_CONTRACTS[receipt.sourceId]
  if (!contract || receipt.parameterVersion !== contract.parameterVersion) return null
  if (!instant(receipt.observedAt) || !instant(knowledgeCutoff) ||
    !validProofReference({ path: receipt.path, sha256: receipt.hash })) return null
  return { stream: contract.stream, populationKey: contract.populationKey,
    read: receipt.read, historicalCoverage: receipt.historicalCoverage,
    window: receipt.window, observedAt: new Date(receipt.observedAt).toISOString(),
    knowledgeCutoff: new Date(knowledgeCutoff).toISOString(),
    proofRefs: [{ path: receipt.path, sha256: receipt.hash }], gaps: receipt.gaps ?? [],
    sourceDefinition: { sourceId: receipt.sourceId, parameterVersion: receipt.parameterVersion,
      temporalCapability: receipt.temporalCapability ?? null, query: receipt.query ?? null,
      fieldsRequested: receipt.fieldsRequested ?? [], scopeMatched: receipt.query === contract.query,
      recognizedTemporalCapability: 'current-state-selected' } }
}

function normalizedCapture(source) {
  if (source.type !== 'capture-receipt' || source.capture?.schema !== 'qa-progress-history-window/v1') return null
  const receipts = source.capture.receipts ?? []
  const claims = receipts.map(receipt => captureClaim(receipt, source.capture.knowledgeCutoff)).filter(Boolean)
  const diagnostics = claims.flatMap(claim => [
    diagnostic('current-state-population-narrow',
      'Retain selector membership as partial evidence; supply authoritative verification-event history.'),
    claim.sourceDefinition.scopeMatched ? null : diagnostic('source-definition-mismatch',
      'Retain the receipt fields, but do not trust a changed query as the recognized selector scope.'),
    claim.sourceDefinition.temporalCapability === 'current-state-selected' ? null :
      diagnostic('source-capability-mismatch',
        'Use the recognized current-state limitation; a receipt capability cannot establish exhaustive history.'),
  ].filter(Boolean))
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

const interval = coverageClaimInterval

const knownDifferent = (claim, stream, populationKey) => claim != null &&
  typeof claim === 'object' && !Array.isArray(claim) &&
  ((typeof claim.stream === 'string' && claim.stream.length > 0 && claim.stream !== stream) ||
    (typeof claim.populationKey === 'string' && claim.populationKey.length > 0 &&
      claim.populationKey !== populationKey))

function retainedClaims(sources, stream, populationKey) {
  const expected = { stream, populationKey }
  return sources.flatMap(source => {
    const claims = source?.coverage?.schema === 'qa-progress-calendar-coverage/v1'
      ? source.coverage.claims : null
    if (!Array.isArray(claims)) return [{ sourceId: source?.id,
      qualification: { state: 'qualified', reason: 'COVERAGE_CLAIMS_INVALID' } }]
    return claims.filter(claim => !knownDifferent(claim, stream, populationKey))
      .map(claim => ({ ...(claim != null && typeof claim === 'object' ? claim : {}),
        sourceId: source?.id,
        qualification: qualifyCoverageClaim(claim, { ...expected, sourceId: source?.id }) }))
  })
}

function retainedStreamClaims(sources, stream) {
  return sources.flatMap(source => {
    const claims = source?.coverage?.schema === 'qa-progress-calendar-coverage/v1'
      ? source.coverage.claims : null
    if (!Array.isArray(claims)) return []
    return claims.filter(claim => claim != null && typeof claim === 'object' &&
      !Array.isArray(claim) && claim.stream === stream)
  })
}

const overlaps = (claim, day) => {
  const span = interval(claim)
  return span && span.start < day.end && span.end > day.start
}

const relevantToAge = (claim, day) => !interval(claim) || overlaps(claim, day)

const completeClaim = claim => claim.qualification?.state === 'complete-interval'

function historicalAge(lastComplete, claims) {
  if (!lastComplete) return null
  const observations = claims.map(claim => ({ text: claim.observedAt,
    instant: authoritativeObservation(claim) }))
  if (!observations.length || observations.some(item => item.instant == null)) return null
  const latest = Math.max(...observations.map(item => item.instant))
  const referenceObservedAt = observations.filter(item => item.instant === latest)
    .map(item => item.text).sort().at(0)
  const cutoff = authoritativeInstant(lastComplete)
  const days = cutoff == null ? NaN : Math.floor((latest - cutoff) / 86_400_000)
  return Number.isFinite(days) && days >= 0 ? { referenceObservedAt, days } : null
}

const withHistoricalAge = (result, claims) => ({ ...result,
  ...(result.lastComplete ? { lastCompleteAge: historicalAge(result.lastComplete, claims) } : {}) })

function unlocatableResult(claims, day) {
  const located = claims.filter(claim => interval(claim) && overlaps(claim, day))
  if (!located.length) return { status: 'partial', reason: 'COVERAGE_INTERVAL_UNLOCATABLE',
    lastComplete: null, proof: [] }
  const retained = selectCoverageIntervals(located, day, completeClaim)
  const lastComplete = retained.status === 'complete' ? retained.cutoff : retained.lastComplete ?? null
  return withHistoricalAge({ status: 'partial', reason: 'COVERAGE_INTERVAL_UNLOCATABLE',
    lastComplete, proof: [] }, claims.filter(claim => relevantToAge(claim, day)))
}

export function coverageForDay(sources, day, options = {}) {
  const general = retainedCoverageForDay(sources, day, options)
  const rtt = (options.stream ?? 'rtt') === 'rtt' && (options.populationKey ?? POPULATION) === POPULATION
  return rtt ? preferLabelCoverage(general, rttLabelCoverage(sources, day)) : general
}

// D6: a complete current-label read fills only the absence of authoritative proof (none, or a narrower legacy
// population). A complete or conflicting authoritative result stays, so its reason is never hidden.
const REPLACEABLE = new Set(['COVERAGE_UNPROVEN', 'COVERAGE_POPULATION_NARROWER'])
export const preferLabelCoverage = (general, label) => label && general.status !== 'complete' && REPLACEABLE.has(general.reason)
  ? label : general

function retainedCoverageForDay(sources, day, { stream = 'rtt', populationKey = POPULATION } = {}) {
  const retained = retainedClaims(sources, stream, populationKey)
  if (retained.some(claim => !interval(claim))) return unlocatableResult(retained, day)
  const relevant = retained.filter(claim => overlaps(claim, day))
  if (!relevant.length) {
    const narrower = retainedStreamClaims(sources, stream).filter(claim => overlaps(claim, day))
    if (narrower.length) return { status: 'partial', reason: 'COVERAGE_POPULATION_NARROWER', proof: [] }
    return { status: 'unknown', reason: 'COVERAGE_UNPROVEN', proof: [] }
  }
  const selected = selectCoverageIntervals(relevant, day, completeClaim)
  if (selected.status !== 'complete') return withHistoricalAge({ ...selected, proof: [] }, relevant)
  return { status: 'complete', reason: 'EXHAUSTIVE_POPULATION_PROVEN',
    proof: selected.claims.map(claim => ({ sourceId: claim.sourceId, observedAt: claim.observedAt,
      knowledgeCutoff: claim.knowledgeCutoff, window: claim.window, proofRefs: claim.proofRefs })) }
}

export const rttPopulationKey = POPULATION
