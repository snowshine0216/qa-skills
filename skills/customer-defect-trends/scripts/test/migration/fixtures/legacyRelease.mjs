import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../../lib/json-io.mjs'
import { RELEASE_BUNDLE_SCHEMA_VERSION } from '../../../lib/analytics/releaseBundle.mjs'
import { managerProjectionPath } from '../../../lib/projection/write.mjs'
import { publishReleaseBundle } from '../../../lib/refresh/releaseBundle.mjs'

export const RELEASE = '25.12'
export const SNAPSHOT = 'snapshot-1'

export function features(release = RELEASE, rows = [{ key: 'F-1' }, { key: 'F-2' }]) {
  return { release, features: rows.map((row) => ({ ...row, release })) }
}

export function prs(release = RELEASE) {
  return {
    release,
    features: [
      { key: 'F-1', storyKeys: ['S-1'], prs: [{ url: 'https://example.test/pull/1', number: 1 }] },
      { key: 'F-2', storyKeys: [], prs: [] },
    ],
  }
}

export function hashes(featureRows = features(), prRows = prs()) {
  return {
    'features.json': createHash('sha256').update(JSON.stringify(featureRows)).digest('hex'),
    'prs.json': createHash('sha256').update(JSON.stringify(prRows)).digest('hex'),
  }
}

export function current() {
  return {
    schemaVersion: 'customer-defect-trends-current/v1', snapshotId: SNAPSHOT,
    reviewRevision: 3, publishedAt: '2026-09-13T00:00:00.000Z', assessmentStatus: 'complete',
    assessmentIntegrated: true, fullRefreshComplete: true, refreshStatus: 'published',
  }
}

export function snapshotRoot(root) {
  return join(root, 'snapshots', SNAPSHOT)
}

export function cohortRoot(root) {
  return join(snapshotRoot(root), 'cohorts', RELEASE)
}

export async function plantLegacy(root) {
  await writeJsonAtomic(join(root, 'CURRENT.json'), current())
  await writeJsonAtomic(join(snapshotRoot(root), 'refresh-manifest.json'), {
    snapshotId: SNAPSHOT, reviewRevision: 3, refreshStatus: 'published',
  })
  await writeJsonAtomic(managerProjectionPath(snapshotRoot(root)), {
    snapshotId: SNAPSHOT, reviewRevision: 3, strip: { population: 2 }, analytics: {},
    features: { release: RELEASE, releases: [RELEASE], rows: [] },
  })
  await writeJsonAtomic(join(cohortRoot(root), 'features.json'), features())
  await writeJsonAtomic(join(cohortRoot(root), 'prs.json'), prs())
  await writeJsonAtomic(join(snapshotRoot(root), 'analytics', 'metrics.json'), [{ metricId: 'global', value: 999 }])
  await writeJsonAtomic(join(snapshotRoot(root), 'analytics', 'families.json'), [])
  writeFileSync(join(root, 'overlay-accepts.jsonl'), '{"accepted":"keep"}\n{"proposed":"keep"}\n')
}

export function v2Artifacts() {
  return {
    'analytics.json': { metrics: [{ metricId: 'volume', value: 2 }] },
    'features.json': features(), 'prs.json': prs(), 'pr-evidence.json': [],
    'metric-reconciliation.json': {}, 'evidence-ledgers.json': {}, 'evidence-attempts.json': {},
    'findings.json': {}, 'prevention.json': {},
  }
}

export async function plantV2(root) {
  await plantLegacy(root)
  return publishReleaseBundle({
    snapshotRoot: snapshotRoot(root), schemaVersion: RELEASE_BUNDLE_SCHEMA_VERSION,
    release: RELEASE, version: 'v2-original', availability: 'partial',
    cohort: {
      snapshotId: SNAPSHOT, attributionRevision: 'lineage-a', definitionPolicy: 'policy-a',
      sourceDigests: { original: 'keep' },
      observationWindow: { asOf: '2026-09-13T00:00:00.000Z', days: 90 },
    },
    artifacts: v2Artifacts(),
  })
}

export function legacyReleaseFixture() {
  return { RELEASE, SNAPSHOT, features, prs, hashes, current, snapshotRoot, cohortRoot, plantLegacy, v2Artifacts, plantV2 }
}
