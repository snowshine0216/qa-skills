import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { digestOf } from '../../../lib/delivery/digest.mjs'
import { RELEASE_BUNDLE_V3_SCHEMA_VERSION } from '../../../lib/analytics/releaseBundle.mjs'

export function capturedInput(snapshotRoot, version = 'captured-r1') {
  const sourceDigest = digestOf({ path: 'legacy/features.json' })
  const prsSourceDigest = digestOf({ path: 'legacy/prs.json' })
  return {
    snapshotRoot, schemaVersion: RELEASE_BUNDLE_V3_SCHEMA_VERSION,
    release: '25.12', version, availability: 'partial',
    cohort: { snapshotId: 'snap-1', attributionRevision: 'lineage-a', definitionPolicy: 'policy-a', sourceDigests: { features: sourceDigest } },
    artifacts: {
      'features.json': { release: '25.12', features: [{ key: 'F12-A' }, { key: 'F12-B' }] },
      'prs.json': { features: [] },
    },
    inventory: {
      features: { status: 'captured', count: 2, completeness: 'unknown', reason: 'legacy-query-receipt-missing', sourceDigest },
      prs: { status: 'captured', completeness: 'partial', sourceDigest: prsSourceDigest },
    },
    evidenceAvailability: { requirements: 'not-collected', attempts: 'not-collected' },
    migration: {
      from: 'release-bundle-v2',
      sourceDigests: { 'features.json': sourceDigest, 'prs.json': prsSourceDigest },
      previousBundleVersion: 'v2-original',
    },
  }
}

export function publicationInput(snapshotRoot, release, version, value) {
  return {
    snapshotRoot, release, version, availability: 'full-inventory',
    cohort: {
      snapshotId: 'snap-1', attributionRevision: 'lineage-a', definitionPolicy: 'policy-a',
      sourceDigests: { features: 'fixture-digest' },
      observationWindow: { asOf: '2026-09-11T00:00:00.000Z', days: 90 },
    },
    artifacts: {
      'analytics.json': { metrics: [{ metricId: 'volume', value }] }, 'features.json': {}, 'prs.json': {},
      'pr-evidence.json': [], 'metric-reconciliation.json': {}, 'evidence-ledgers.json': {},
      'evidence-attempts.json': {}, 'findings.json': {}, 'prevention.json': {},
    },
  }
}

export async function withReleaseBundlePublication(run) {
  const dirs = []
  const snapshotRoot = () => {
    const root = mkdtempSync(join(tmpdir(), 'cdt-release-bundle-'))
    dirs.push(root)
    return root
  }
  const input = (release, version, value) => publicationInput(snapshotRoot(), release, version, value)
  try {
    return await run({ snapshotRoot, input, capturedInput })
  } finally {
    dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true }))
  }
}
