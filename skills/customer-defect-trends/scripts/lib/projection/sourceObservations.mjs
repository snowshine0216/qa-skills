import { buildSourceObservation } from '../investigation/observations.mjs'

const CLAIM = 'source-observation'
const EVIDENCE_GAP = 'supporting-evidence-not-collected'
const GAP = 'origin-acquisition-gap'

const copyIds = (value) => (Array.isArray(value) ? [...value] : [])

function observationId(row) {
  const scope = row.scope != null && typeof row.scope === 'object' ? row.scope : {}
  const origin = scope.origin ?? 'declared'
  const report = scope.reportBuild ?? scope.reportBuildState ?? 'all'
  return `${CLAIM}:${report}:${origin}`
}

function scopeOf(produced) {
  const populationIds = copyIds(produced.populationIds)
  if (produced.scope != null && typeof produced.scope === 'object') {
    return { ...produced.scope, populationIds }
  }
  return { label: produced.scope ?? null, populationIds }
}

function limitationsOf(produced) {
  const listed = copyIds(produced.limitations)
  const supporting = copyIds(produced.supportingEvidence)
  const contradicting = copyIds(produced.contradictingEvidence)
  if (supporting.length === 0 && contradicting.length === 0 && !listed.includes(EVIDENCE_GAP)) {
    return [...listed, EVIDENCE_GAP]
  }
  return listed
}

function asDto(produced) {
  if (produced.status === 'no-input') return null
  return {
    id: observationId(produced),
    claimKind: CLAIM,
    status: produced.status,
    reason: produced.reason,
    scope: scopeOf(produced),
    context: produced.context ?? null,
    contributorIds: copyIds(produced.contributorIds),
    unknownIds: copyIds(produced.unknownIds),
    supportedCount: produced.supportedCount,
    unknownCount: produced.unknownCount,
    total: produced.total,
    knownOrigin: produced.knownOrigin,
    reviewed: produced.reviewed,
    supportingEvidence: copyIds(produced.supportingEvidence),
    contradictingEvidence: copyIds(produced.contradictingEvidence),
    limitations: limitationsOf(produced),
    nextCheck: produced.nextCheck ?? null,
  }
}

function bucketMembers(origins, originId) {
  return origins?.buckets?.find((row) => row.id === originId)?.memberIds ?? null
}

function withOriginScope(produced, origins) {
  const originId = produced.scope != null && typeof produced.scope === 'object' ? produced.scope.origin : null
  if (originId == null || origins == null || produced.status === 'unavailable') return produced
  const members = bucketMembers(origins, originId)
  if (members == null) return { ...produced, status: 'unavailable', reason: 'incompatible-scope' }
  const allowed = new Set(members)
  if (produced.contributorIds.some((id) => !allowed.has(id))) {
    return { ...produced, status: 'unavailable', reason: 'incompatible-scope' }
  }
  return produced
}

function projectOne(input, origins) {
  return asDto(withOriginScope(buildSourceObservation(input), origins))
}

function declaredRows({ sourceObservations, sourceObservation, origins }) {
  if (Array.isArray(sourceObservations)) {
    return sourceObservations.map((row) => projectOne(row, origins)).filter(Boolean)
  }
  if (sourceObservation != null) {
    const row = projectOne(sourceObservation, origins)
    return row == null ? [] : [row]
  }
  return []
}

const gapResult = (reason, context = null) => ({
  rows: [], state: 'no-input', reason, context,
})

export function projectSourceObservations(input = {}) {
  const { sourceObservations, sourceObservation, origins } = input
  if (sourceObservations == null && sourceObservation == null && origins == null) {
    return gapResult('source-observations-absent')
  }
  const rows = declaredRows({ sourceObservations, sourceObservation, origins })
  if (rows.length === 0) {
    return gapResult(
      origins == null ? 'source-observations-absent' : GAP,
      origins?.context ?? null,
    )
  }
  const unavailable = rows.find((row) => row.status === 'unavailable')
  return {
    rows,
    state: rows.some((row) => row.status === 'supported-observation')
      ? 'supported-observation'
      : (unavailable?.status ?? rows[0].status),
    reason: unavailable?.reason ?? null,
    context: origins?.context ?? rows[0]?.context ?? null,
  }
}

function bucketObservation(origins, bucket, unknownIds, populationIds, counts) {
  const unknownReportBuild = origins.scope?.reportBuildState === 'unknown'
  return projectOne({
    scope: {
      kind: 'report-build',
      reportBuild: origins.scope?.reportBuild ?? null,
      ...(unknownReportBuild ? { reportBuildState: 'unknown' } : {}),
      origin: bucket.id,
      populationIds,
    },
    context: origins.context ?? null,
    contributorIds: copyIds(bucket.memberIds),
    unknownIds,
    knownOrigin: counts.knownOrigin,
    reviewed: counts.reviewed,
    total: counts.population,
    supportingEvidence: [],
    contradictingEvidence: [],
    limitations: [EVIDENCE_GAP],
    nextCheck: null,
  }, origins)
}

export function deriveOriginSourceObservations(origins) {
  if (origins?.scope?.evaluationStatus !== 'evaluated') {
    return gapResult(GAP, origins?.context ?? null)
  }
  const unknownIds = copyIds(bucketMembers(origins, 'unknown'))
  const populationIds = copyIds(origins.scope?.populationIds)
  const counts = origins.counts ?? {}
  const rows = (origins.buckets ?? [])
    .filter((bucket) => bucket.id !== 'unknown' && (bucket.memberIds ?? []).length > 0)
    .map((bucket) => bucketObservation(origins, bucket, unknownIds, populationIds, counts))
    .filter(Boolean)
  return {
    rows,
    state: rows.some((row) => row.status === 'supported-observation') ? 'supported-observation' : 'no-input',
    reason: rows.length === 0 ? GAP : null,
    context: origins.context ?? null,
  }
}
