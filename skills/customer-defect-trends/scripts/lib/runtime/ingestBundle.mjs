import { assembleEvidenceAnalyticsInput } from '../analytics/evidenceInput.mjs'
import { deriveAcquisitionReadiness } from '../analytics/acquisitionReadiness.mjs'
import { buildMetricScope, validateAnalyticsInput } from '../analytics/inputContract.mjs'
import { stampMetricDelivery } from '../analytics/compatibility.mjs'
import { churnFeaturesFromSidecar } from '../analytics/churnMajority.mjs'
import { computeAnalytics } from '../analytics/compute.mjs'
import { CALCULATION_VERSION, METRIC_DEFINITION_VERSION } from '../analytics/schema.mjs'
import { buildMetricReconciliation } from '../analytics/reconciliation.mjs'
import { contentDerivedBundleVersion } from '../analytics/releaseBundle.mjs'
import { releaseCohortId } from '../analytics/releaseCohort.mjs'
import { releaseCohortSidecar } from '../analytics/releaseCohortRead.mjs'
import { digestOf } from '../delivery/digest.mjs'
import { buildAnalyticsFindingsEnvelope } from '../investigation/assemble.mjs'
const notCollectedArtifact = Object.freeze({ availability: 'not-collected', digests: [] })

const definitionFingerprint = (config) => digestOf({
  calculationVersion: CALCULATION_VERSION,
  metricDefinitionVersion: METRIC_DEFINITION_VERSION,
  config,
})

const artifactOrNotCollected = (value) => (
  value != null && typeof value === 'object' && Object.keys(value).length > 0
    ? value
    : notCollectedArtifact
)
const failedDiffCount = (prs) => (prs?.evidenceReceipts ?? [])
  .filter((receipt) => receipt.capture?.status === 'failed').length

const prKey = (pr) => `${pr?.owner}/${pr?.repo}#${pr?.number}`

const expectedPrKeys = (prs) => new Set((prs?.features ?? [])
  .flatMap((feature) => feature.prs ?? [])
  .filter((pr) => pr?.owner && pr?.repo && Number.isInteger(pr?.number))
  .map(prKey))

const completeReceipt = (receipt) => receipt?.capture?.status === 'captured'
  && receipt?.completeness?.status === 'complete'

const receiptsCoverPrs = (prs) => {
  const expected = expectedPrKeys(prs)
  if (expected.size === 0) return true
  const receipts = new Map((prs?.evidenceReceipts ?? []).map((receipt) => [prKey(receipt.pr), receipt]))
  return [...expected].every((key) => completeReceipt(receipts.get(key)))
}

const completeAcquisitionReceipt = (receipt) => receipt?.status === 'complete'
  && typeof receipt.source === 'string'
  && typeof receipt.query === 'string'
  && Number.isInteger(receipt.pageCount)
  && receipt.pageCount >= 0
  && Number.isInteger(receipt.itemCount)
  && receipt.itemCount >= 0

const hasCompleteAcquisitionReceipts = (prs) => {
  const receipts = prs?.acquisition?.receipts
  return Array.isArray(receipts) && receipts.length > 0 && receipts.every(completeAcquisitionReceipt)
}

export const bundleAvailability = (prs) => {
  const acquisition = prs?.acquisition?.status
  if (acquisition === 'failed') return 'failed'
  if (acquisition !== 'complete' || !Array.isArray(prs?.features) || !hasCompleteAcquisitionReceipts(prs)) return 'partial'
  if (failedDiffCount(prs) > 0 || !receiptsCoverPrs(prs)) return 'partial'
  return 'full-inventory'
}

const cohortForBundle = ({ snapshotId, release, config, sources, lineage, introductions }) => ({
  snapshotId,
  reportBuildScope: sources.input.reportBuildScope ?? config.reportBuildScope ?? null,
  attributionRevision: digestOf({ lineage, introductions }),
  definitionPolicy: definitionFingerprint(config),
  sourceDigests: { ...(sources.input.sourceDigests ?? {}) },
  observationWindow: sources.input.census?.window ?? null,
})

const assembledOf = (sources) => (
  sources.captures == null
    ? null
    : assembleEvidenceAnalyticsInput(sources.captures, sources.policy ?? sources.captures.policy ?? {})
)

const assembledFields = (assembled) => {
  if (assembled == null) return {}
  const input = assembled.input
  return {
    coverage: input.coverage,
    coverageScopes: input.coverageScopes,
    aggregateCoverageStatus: input.aggregateCoverageStatus,
    matrixCells: input.matrixCells,
    sourceFieldMap: input.sourceFieldMap,
    populationPolicy: input.populationPolicy,
    productScope: input.productScope,
    surfacePolicy: input.surfacePolicy,
    surfaceMemberships: input.surfaceMemberships,
    window: input.window,
    definitionVersion: input.definitionVersion,
  }
}

const computeInputForBundle = ({ sources, prs, release, bundleRevision }) => {
  const assembled = assembledOf(sources)
  const input = sources.input ?? {}
  const merged = {
    ...input,
    ...assembledFields(assembled),
    census: input.census,
    findings: input.findings,
    execution: input.execution,
    deliveryChurn: input.deliveryChurn ?? sources.captures?.deliveryChurn ?? {},
    churnFeatures: churnFeaturesFromSidecar(prs),
    snapshotId: input.snapshotId,
    sourceDigests: { ...(input.sourceDigests ?? {}), ...(assembled?.input.sourceDigests ?? {}) },
    cohortId: releaseCohortId(release),
    ...(bundleRevision == null ? {} : { bundleRevision }),
  }
  validateAnalyticsInput(merged)
  return { assembled, merged, scope: buildMetricScope(merged) }
}

const sourceIdsOf = (fields) => [...new Set((fields ?? []).map((row) => row.sourceId).filter(Boolean))]

const readinessOf = ({ sources, assembled, metrics }) => deriveAcquisitionReadiness(
  sources.captures?.receipts ?? sources.receipts ?? [],
  { fields: assembled?.input.sourceFieldMap ?? [], metrics },
).input.readiness

const analyticsForBundle = ({ sources, prs, release, bundleRevision }) => {
  const { assembled, merged, scope } = computeInputForBundle({ sources, prs, release, bundleRevision })
  const analytics = computeAnalytics(merged)
  const readiness = readinessOf({ sources, assembled, metrics: analytics.metrics })
  const sourceFieldMap = assembled?.input.sourceFieldMap ?? []
  const stamp = { readiness, scopeDigest: scope.scopeDigest, sourceIds: sourceIdsOf(sourceFieldMap) }
  return {
    ...analytics,
    metrics: analytics.metrics.map((metric) => stampMetricDelivery(metric, stamp)),
    readiness,
    scopeDigest: scope.scopeDigest,
    sourceFieldMap,
    exclusions: [...(assembled?.exclusions ?? []), ...(analytics.exclusions ?? [])],
  }
}

const versionForBundle = ({ sources, prs, lineage, introductions, config, analytics, features }) => (
  contentDerivedBundleVersion({
    sources,
    prs,
    lineage,
    introductions,
    definitionFingerprint: definitionFingerprint(config),
    calculatedArtifacts: { analytics, features },
  })
)

const artifactsForBundle = ({ sources, prs, analytics, features, release }) => {
  const prEvidence = prs.evidenceReceipts ?? []
  const investigation = analytics.investigation ?? {}
  return {
    'analytics.json': analytics,
    'features.json': features,
    'prs.json': prs,
    'pr-evidence.json': prEvidence,
    'metric-reconciliation.json': buildMetricReconciliation({
      release, metrics: analytics.metrics, prEvidence, memberships: analytics.memberships,
    }),
    'evidence-ledgers.json': sources.input.evidenceLedgers ?? notCollectedArtifact,
    'evidence-attempts.json': sources.input.evidenceAttempts ?? notCollectedArtifact,
    'findings.json': buildAnalyticsFindingsEnvelope({
      sourceObservation: investigation.sourceObservation,
      findings: investigation.findings,
      dossiers: investigation.dossiers,
      hypothesisTables: analytics.hypothesisTables,
      claims: investigation.claims,
    }),
    'prevention.json': artifactOrNotCollected(analytics.prevention),
  }
}

export const buildReleaseBundleCandidate = ({
  snapshotId,
  release,
  config,
  sources,
  prs,
  lineage,
  introductions,
}) => {
  const features = releaseCohortSidecar({ release, ...sources, introductions })
  const preliminaryAnalytics = analyticsForBundle({ sources, prs, release })
  const version = versionForBundle({
    sources, prs, lineage, introductions, config, analytics: preliminaryAnalytics, features,
  })
  const analytics = analyticsForBundle({ sources, prs, release, bundleRevision: version })
  return {
    version,
    availability: bundleAvailability(prs),
    cohort: cohortForBundle({ snapshotId, release, config, sources, lineage, introductions }),
    artifacts: artifactsForBundle({ sources, prs, analytics, features, release }),
  }
}
