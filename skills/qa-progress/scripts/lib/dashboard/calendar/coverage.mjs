import { selectCoverageIntervals } from './coverage-intervals.mjs'
import { authoritativeInstant, authoritativeObservation } from './proof-time.mjs'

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

function interval(claim) {
  const window = claim?.window
  const start = authoritativeInstant(window?.start)
  const end = authoritativeInstant(window?.end)
  if (start == null || end == null || start >= end) return null
  return { start, end }
}

function completeClaim(claim) {
  const span = interval(claim)
  if (!span || claim.read !== 'complete' || claim.historicalCoverage !== 'complete') return false
  if (claim.sourceDefinition != null) return false
  if (claim.window.bounds !== '[start,end)' || claim.window.timeZone !== 'Asia/Shanghai') return false
  const observed = authoritativeObservation(claim)
  const cutoff = authoritativeInstant(claim.knowledgeCutoff)
  if (observed == null || cutoff == null || span.end > observed || observed > cutoff) return false
  if (!Array.isArray(claim.proofRefs) || !claim.proofRefs.length) return false
  if (claim.proofRefs.some(ref => !ref?.path || !/^[a-f0-9]{64}$/.test(ref.sha256 ?? ''))) return false
  return Array.isArray(claim.gaps) && claim.gaps.length === 0
}

function retainedClaims(sources, stream, populationKey) {
  return sources.flatMap(source => source.coverage?.schema === 'qa-progress-calendar-coverage/v1'
    ? (source.coverage.claims ?? []).filter(claim => claim.stream === stream &&
      claim.populationKey === populationKey).map(claim => ({ ...claim, sourceId: source.id }))
    : [])
}

function retainedStreamClaims(sources, stream) {
  return sources.flatMap(source => source.coverage?.schema === 'qa-progress-calendar-coverage/v1'
    ? (source.coverage.claims ?? []).filter(claim => claim.stream === stream)
    : [])
}

const overlaps = (claim, day) => {
  const span = interval(claim)
  return span && span.start < day.end && span.end > day.start
}

function unlocatableResult(claims, day) {
  const located = claims.filter(claim => interval(claim) && overlaps(claim, day))
  if (!located.length) return { status: 'partial', reason: 'COVERAGE_INTERVAL_UNLOCATABLE',
    lastComplete: null, proof: [] }
  const retained = selectCoverageIntervals(located, day, completeClaim)
  const lastComplete = retained.status === 'complete' ? retained.cutoff : retained.lastComplete ?? null
  return { status: 'partial', reason: 'COVERAGE_INTERVAL_UNLOCATABLE', lastComplete, proof: [] }
}

export function coverageForDay(sources, day, { stream = 'rtt', populationKey = POPULATION } = {}) {
  const retained = retainedClaims(sources, stream, populationKey)
  if (retained.some(claim => !interval(claim))) return unlocatableResult(retained, day)
  const relevant = retained.filter(claim => overlaps(claim, day))
  if (!relevant.length) {
    const narrower = retainedStreamClaims(sources, stream).filter(claim => overlaps(claim, day))
    if (narrower.length) return { status: 'partial', reason: 'COVERAGE_POPULATION_NARROWER', proof: [] }
    return { status: 'unknown', reason: 'COVERAGE_UNPROVEN', proof: [] }
  }
  const selected = selectCoverageIntervals(relevant, day, completeClaim)
  if (selected.status !== 'complete') return { ...selected, proof: [] }
  return { status: 'complete', reason: 'EXHAUSTIVE_POPULATION_PROVEN',
    proof: selected.claims.map(claim => ({ sourceId: claim.sourceId, observedAt: claim.observedAt,
      knowledgeCutoff: claim.knowledgeCutoff, window: claim.window, proofRefs: claim.proofRefs })) }
}

export const rttPopulationKey = POPULATION
