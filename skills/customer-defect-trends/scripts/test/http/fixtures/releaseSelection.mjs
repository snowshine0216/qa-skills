import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect } from 'vitest'
import { writeJsonAtomic } from '../../../../../../lib/json-io.mjs'
import { createTrendsHttpOptions } from '../../../lib/http/serve.mjs'
import { createTrendsServer } from '../../../lib/http/server.mjs'
import { managerProjectionPath } from '../../../lib/projection/write.mjs'
import { writeCurrent } from '../../../lib/refresh/pointer.mjs'
import { publishReleaseBundle } from '../../../lib/refresh/releaseBundle.mjs'
import { snapshotDir } from '../../../lib/refresh/store.mjs'

export const SNAPSHOT_ID = 'snap-release-selection'
export const POPULATION = 4
export const RELEASE_MEMBERS = Object.freeze({
  '25.12': ['F12-A', 'F12-B'], '25.11': ['F11-A'], '25.08': ['F08-A'],
})

function writeManifest(root, snapshotId, reviewRevision) {
  return writeJsonAtomic(join(root, 'refresh-manifest.json'), {
    snapshotId, reviewRevision, digest: `digest-${snapshotId}`, refreshStatus: 'published',
    assessmentIntegrated: true, assessmentStatus: 'complete', fullRefreshComplete: true,
  })
}

function artifactsFor(release, snapshotId = SNAPSHOT_ID, members = RELEASE_MEMBERS[release]) {
  return {
    'analytics.json': {
      metrics: [{ metricId: 'change-spread', numerator: { ids: [`${snapshotId}-member`] } }],
      memberships: { 'change-spread': { numeratorIds: [`${snapshotId}-member`], denominatorIds: [] } },
    },
    'features.json': { release, features: members.map((key) => ({ key, summary: key })) },
    'prs.json': { features: members.map((key) => ({ key, prs: [] })) },
    'pr-evidence.json': [], 'metric-reconciliation.json': {}, 'evidence-ledgers.json': {},
    'evidence-attempts.json': {}, 'findings.json': {}, 'prevention.json': {},
  }
}

export function publishRelease(root, release, snapshotId = SNAPSHOT_ID, options = {}) {
  return publishReleaseBundle({
    snapshotRoot: root, release, version: options.version ?? `bundle-${release}`,
    availability: options.availability ?? 'full-inventory',
    cohort: {
      snapshotId, attributionRevision: 'fixture-lineage', definitionPolicy: 'fixture-policy',
      sourceDigests: { features: `fixture-${release}` },
      observationWindow: { asOf: '2026-09-13T00:00:00.000Z', days: 90 },
    },
    artifacts: artifactsFor(release, snapshotId, options.members),
  })
}

export function persistedProjection(defaultRelease, reviewRevision = 7) {
  return {
    ...(defaultRelease === '25.12' ? { featureRelease: defaultRelease } : {}),
    snapshotId: defaultRelease === '25.12' ? SNAPSHOT_ID : undefined,
    reviewRevision, strip: { population: POPULATION },
    analytics: { metrics: [{ metricId: 'global-statistic', value: POPULATION }] },
    features: {
      release: defaultRelease,
      rows: Object.entries(RELEASE_MEMBERS).flatMap(([release, keys]) => keys.map((key) => ({ key, release }))),
      releases: [...Object.keys(RELEASE_MEMBERS), '25.06'],
    },
  }
}

export async function readManager(base, suffix = '') {
  const response = await fetch(`${base}/api/manager${suffix}`)
  expect(response.status).toBe(200)
  return response.json()
}

export function identityOf({ snapshotId, featureRelease, bundleVersion }) {
  return { snapshotId, featureRelease, bundleVersion }
}

export async function withReleaseSelectionHarness(run) {
  const opened = []
  const dirs = []
  const startFixture = async (defaultRelease, releases = Object.keys(RELEASE_MEMBERS)) => {
    const outputRoot = mkdtempSync(join(tmpdir(), 'cdt-release-selection-'))
    dirs.push(outputRoot)
    const root = snapshotDir(outputRoot, SNAPSHOT_ID)
    await writeCurrent(outputRoot, { snapshotId: SNAPSHOT_ID, reviewRevision: 7 })
    await writeManifest(root, SNAPSHOT_ID, 7)
    await writeJsonAtomic(managerProjectionPath(root), persistedProjection(defaultRelease))
    await Promise.all(releases.map((release) => publishRelease(root, release)))
    const server = createTrendsServer(createTrendsHttpOptions({ outputRoot }))
    opened.push(server)
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    return { base: `http://127.0.0.1:${server.address().port}`, outputRoot }
  }
  try {
    return await run({ startFixture })
  } finally {
    await Promise.all(opened.map((server) => new Promise((resolve) => server.close(resolve))))
    dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true }))
  }
}
