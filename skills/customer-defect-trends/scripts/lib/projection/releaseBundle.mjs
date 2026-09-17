import { projectFeatures } from './features.mjs'
import { projectQuantitative } from './quantitative.mjs'
import { sanitizeAnalyticsBundle } from '../analytics/compatibility.mjs'
import { readableInventory, readableMetrics, releaseReadiness } from '../analytics/releaseReadiness.mjs'

const emptyAnalytics = () => projectQuantitative({})
const unavailableFeatures = (features, release, availability) => ({
  release,
  releases: [...new Set([...(features?.releases ?? []), release])].sort(),
  rows: [],
  availability,
})

const mergeFeatures = (features = {}, prs = {}) => {
  const byKey = Object.fromEntries((prs.features ?? []).map((row) => [row.key, row]))
  return {
    ...features,
    features: (features.features ?? []).map((row) => ({
      ...row,
      storyKeys: [...(byKey[row.key]?.storyKeys ?? row.storyKeys ?? [])],
      prs: [...(byKey[row.key]?.prs ?? row.prs ?? [])],
    })),
  }
}

const scopedEvidence = (artifacts, available) => ({
  ledgers: available ? artifacts['evidence-ledgers.json'] ?? null : null,
  attempts: available ? artifacts['evidence-attempts.json'] ?? null : null,
  findings: available ? artifacts['findings.json'] ?? null : null,
  prevention: available ? artifacts['prevention.json'] ?? null : null,
})

const withSourceMetadata = (features, bundle) => ({
  ...features,
  sourceCompleteness: bundle.manifest?.inventory?.features?.completeness ?? (bundle.manifest?.availability === 'full-inventory' ? 'complete' : 'unknown'),
  sourceReason: bundle.manifest?.inventory?.features?.reason ?? null,
})

export function projectReleaseBundle(projection, release, bundle) {
  const inventoryAvailable = readableInventory(bundle)
  const metricsAvailable = readableMetrics(bundle)
  const artifacts = bundle?.artifacts ?? {}
  const features = inventoryAvailable
    ? projectFeatures([mergeFeatures(artifacts['features.json'], artifacts['prs.json'])], { release })
    : null
  return {
    ...projection,
    featureRelease: release,
    availability: bundle?.availability ?? 'not-collected',
    bundleVersion: bundle?.version ?? null,
    analytics: artifacts['findings.json'] == null && !metricsAvailable
      ? emptyAnalytics()
      : projectQuantitative(
        metricsAvailable ? sanitizeAnalyticsBundle(artifacts['analytics.json'] ?? {}) : {},
        artifacts['findings.json'],
      ),
    features: features ? withSourceMetadata(features, bundle) : unavailableFeatures(projection.features, release, bundle?.availability ?? 'not-collected'),
    evidence: scopedEvidence(artifacts, inventoryAvailable),
    evidenceAvailability: bundle?.evidenceAvailability ?? null,
    readiness: releaseReadiness(bundle),
    lastAttempt: bundle?.lastAttempt ?? null,
  }
}
