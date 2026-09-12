import { churnFeaturesFromSidecar } from '../analytics/churnMajority.mjs'
import { computeAnalytics } from '../analytics/compute.mjs'
import { CALCULATION_VERSION, METRIC_DEFINITION_VERSION } from '../analytics/schema.mjs'
import { buildMetricReconciliation } from '../analytics/reconciliation.mjs'
import { contentDerivedBundleVersion } from '../analytics/releaseBundle.mjs'
import { releaseCohortId } from '../analytics/releaseCohort.mjs'
import { releaseCohortSidecar } from '../analytics/releaseCohortRead.mjs'
import { digestOf } from '../delivery/digest.mjs'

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

const analyticsForBundle = ({ sources, prs, release, bundleRevision }) => computeAnalytics({
  ...sources.input,
  churnFeatures: churnFeaturesFromSidecar(prs),
  cohortId: releaseCohortId(release),
  ...(bundleRevision == null ? {} : { bundleRevision }),
})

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
  return {
    'analytics.json': analytics,
    'features.json': features,
    'prs.json': prs,
    'pr-evidence.json': prEvidence,
    'metric-reconciliation.json': buildMetricReconciliation({ release, metrics: analytics.metrics, prEvidence }),
    'evidence-ledgers.json': sources.input.evidenceLedgers ?? notCollectedArtifact,
    'evidence-attempts.json': sources.input.evidenceAttempts ?? notCollectedArtifact,
    'findings.json': artifactOrNotCollected(analytics.investigation?.findings),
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
