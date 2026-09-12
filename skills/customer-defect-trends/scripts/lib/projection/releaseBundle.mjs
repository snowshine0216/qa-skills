import { projectFeatures } from './features.mjs'
import { projectQuantitative } from './quantitative.mjs'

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

export function projectReleaseBundle(projection, release, bundle) {
  const available = bundle?.availability === 'full-inventory'
  const artifacts = bundle?.artifacts ?? {}
  const features = available
    ? projectFeatures([mergeFeatures(artifacts['features.json'], artifacts['prs.json'])], { release })
    : null
  return {
    ...projection,
    featureRelease: release,
    availability: bundle?.availability ?? 'not-collected',
    bundleVersion: bundle?.version ?? null,
    analytics: available ? projectQuantitative(artifacts['analytics.json']) : emptyAnalytics(),
    features: features ?? unavailableFeatures(projection.features, release, bundle?.availability ?? 'not-collected'),
    evidence: scopedEvidence(artifacts, available),
  }
}
