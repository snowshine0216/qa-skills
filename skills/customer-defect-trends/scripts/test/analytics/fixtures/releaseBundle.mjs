import { digestOf } from '../../../lib/delivery/digest.mjs'
import {
  RELEASE_BUNDLE_V3_SCHEMA_VERSION,
  createReleaseBundleManifest,
} from '../../../lib/analytics/releaseBundle.mjs'

export function releaseBundleFixture() {
  const root = '/tmp/customer-defect-trends/snapshots/snap-1'
  const artifacts = {
    'features.json': [{ key: 'FEAT-1' }],
    'analytics.json': { metrics: [] },
    'prs.json': {}, 'pr-evidence.json': [], 'metric-reconciliation.json': {}, 'evidence-ledgers.json': {},
    'evidence-attempts.json': {}, 'findings.json': {}, 'prevention.json': {},
  }
  const capturedArtifacts = {
    'features.json': { release: '25.12', features: [{ key: 'F12-A' }, { key: 'F12-B' }] },
    'prs.json': { features: [{ key: 'F12-A', prs: [] }, { key: 'F12-B', prs: [] }] },
  }
  const capturedManifest = () => {
    const featureSourceDigest = digestOf({ source: 'legacy-features.json' })
    const prsSourceDigest = digestOf({ source: 'legacy-prs.json' })
    return createReleaseBundleManifest({
      schemaVersion: RELEASE_BUNDLE_V3_SCHEMA_VERSION,
      release: '25.12', version: 'captured-r1', availability: 'partial',
      cohort: {
        snapshotId: 'snap-1', attributionRevision: 'lineage-r2', definitionPolicy: 'policy-v1',
        sourceDigests: { features: featureSourceDigest, prs: prsSourceDigest },
      },
      artifacts: capturedArtifacts,
      inventory: {
        features: {
          status: 'captured', count: 2, completeness: 'unknown',
          reason: 'legacy-query-receipt-missing', sourceDigest: featureSourceDigest,
        },
        prs: { status: 'captured', completeness: 'partial', sourceDigest: prsSourceDigest },
      },
      evidenceAvailability: { requirements: 'not-collected', attempts: 'not-collected' },
      migration: {
        from: 'release-bundle-v2',
        sourceDigests: {
          'cohorts/25.12/bundles/r0/features.json': featureSourceDigest,
          'cohorts/25.12/bundles/r0/prs.json': prsSourceDigest,
        },
        previousBundleVersion: 'r0',
      },
    })
  }
  return { root, artifacts, capturedArtifacts, capturedManifest }
}
