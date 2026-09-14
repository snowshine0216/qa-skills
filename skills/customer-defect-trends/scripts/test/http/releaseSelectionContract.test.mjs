import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { managerProjectionPath } from '../../lib/projection/write.mjs'
import { writeCurrent } from '../../lib/refresh/pointer.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import {
  POPULATION, RELEASE_MEMBERS, SNAPSHOT_ID, identityOf, persistedProjection, publishRelease,
  readManager, withReleaseSelectionHarness,
} from './fixtures/releaseSelection.mjs'

async function expectPinnedMetricRetention({ startFixture }) {
  const { base, outputRoot } = await startFixture('25.12')
  const listed = await fetch(`${base}/api/metrics?release=25.12`).then((response) => response.json())
  expect(listed.context).toEqual({ snapshotId: SNAPSHOT_ID, reviewRevision: 7,
    lineageRevision: 'fixture-lineage', featureRelease: '25.12', bundleVersion: 'bundle-25.12',
    caseRevision: null, definitionVersion: 'fixture-policy' })
  const nextSnapshot = 'snap-release-selection-next'
  const nextRoot = snapshotDir(outputRoot, nextSnapshot)
  await writeJsonAtomic(managerProjectionPath(nextRoot), {
    ...persistedProjection('25.12', 8), snapshotId: nextSnapshot,
  })
  await writeJsonAtomic(join(nextRoot, 'refresh-manifest.json'), {
    snapshotId: nextSnapshot, reviewRevision: 8, digest: `digest-${nextSnapshot}`, refreshStatus: 'published',
    assessmentIntegrated: true, assessmentStatus: 'complete', fullRefreshComplete: true,
  })
  await publishRelease(nextRoot, '25.12', nextSnapshot)
  await writeCurrent(outputRoot, { snapshotId: nextSnapshot, reviewRevision: 8 })
  const contextQuery = encodeURIComponent(JSON.stringify(listed.context))
  const retainedManager = await fetch(`${base}/api/manager?release=25.12&bundleVersion=bundle-25.12&context=${contextQuery}`)
  expect(retainedManager.status).toBe(200)
  expect((await retainedManager.json()).context).toEqual(listed.context)
  const retained = await fetch(`${base}/api/metrics/change-spread?release=25.12&bundleVersion=bundle-25.12&context=${contextQuery}`)
  expect(retained.status).toBe(200)
  expect((await retained.json()).membership.numeratorIds).toEqual([`${SNAPSHOT_ID}-member`])
  rmSync(join(outputRoot, 'CURRENT.json'))
  expect((await fetch(`${base}/api/metrics/change-spread?release=25.12&bundleVersion=bundle-25.12&context=${contextQuery}`)).status).toBe(200)
  await writeCurrent(outputRoot, { snapshotId: nextSnapshot, reviewRevision: 8 })
  await writeJsonAtomic(join(snapshotDir(outputRoot, SNAPSHOT_ID), 'refresh-manifest.json'), {
    snapshotId: SNAPSHOT_ID, reviewRevision: 999, digest: 'digest-snap-release-selection', refreshStatus: 'published',
    assessmentIntegrated: true, assessmentStatus: 'complete', fullRefreshComplete: true,
  })
  expect((await fetch(`${base}/api/metrics/change-spread?release=25.12&bundleVersion=bundle-25.12&context=${contextQuery}`)).status).toBe(409)
  await writeJsonAtomic(join(snapshotDir(outputRoot, SNAPSHOT_ID), 'refresh-manifest.json'), {
    snapshotId: SNAPSHOT_ID, reviewRevision: 7, digest: 'staged', refreshStatus: 'awaiting_assessment',
  })
  expect((await fetch(`${base}/api/metrics/change-spread?release=25.12&bundleVersion=bundle-25.12&context=${contextQuery}`)).status).toBe(409)
  rmSync(join(snapshotDir(outputRoot, SNAPSHOT_ID), 'refresh-manifest.json'))
  expect((await fetch(`${base}/api/metrics/change-spread?release=25.12&bundleVersion=bundle-25.12&context=${contextQuery}`)).status).toBe(409)
  const expected = { ...listed.context, bundleVersion: 'missing' }
  const stale = await fetch(`${base}/api/metrics/change-spread?release=25.12&bundleVersion=missing&context=${encodeURIComponent(JSON.stringify(expected))}`)
  expect(stale.status).toBe(409)
  expect(await stale.json()).toEqual({
    error: 'stale_context', expected,
    actual: { ...listed.context, snapshotId: nextSnapshot, reviewRevision: 8 },
  })
  const conflict = await fetch(`${base}/api/metrics/change-spread?release=25.11&bundleVersion=bundle-25.12&context=${contextQuery}`)
  expect(conflict.status).toBe(400)
  expect(await conflict.json()).toEqual({ error: 'invalid_query' })
  for (const query of ['release=../25.12', 'release=25.12&bundleVersion=../bundle', 'release=25.12&bundleVersion=%00', 'context=%7B']) {
    expect((await fetch(`${base}/api/metrics/change-spread?${query}`)).status).toBe(400)
  }
}

describe('persisted release selection contract', () => {
  it('same release on first load and explicit selection has identical Feature members', async () => {
    await withReleaseSelectionHarness(async ({ startFixture }) => {
      for (const defaultRelease of ['25.12', '25.08']) {
        const { base } = await startFixture(defaultRelease)
        const firstLoad = await readManager(base)
        const explicit = await readManager(base, `?release=${defaultRelease}`)
        const expectedMembers = RELEASE_MEMBERS[defaultRelease]
        const defaultMetrics = await fetch(`${base}/api/metrics`).then((response) => response.json())
        const explicitMetrics = await fetch(`${base}/api/metrics?release=${defaultRelease}`).then((response) => response.json())
        expect(firstLoad.features.rows.map((row) => row.key)).toEqual(expectedMembers)
        expect(explicit.features.rows.map((row) => row.key)).toEqual(expectedMembers)
        expect(identityOf(firstLoad)).toEqual(identityOf(explicit))
        expect(firstLoad.context).toEqual(explicit.context)
        expect(firstLoad.context.featureRelease).toBe(defaultRelease)
        expect(defaultMetrics.context).toEqual(explicitMetrics.context)
        expect(defaultMetrics.context.featureRelease).toBe(defaultRelease)
        expect(identityOf(firstLoad)).toEqual({
          snapshotId: SNAPSHOT_ID, featureRelease: defaultRelease, bundleVersion: `bundle-${defaultRelease}`,
        })
        expect(firstLoad.strip.population).toBe(POPULATION)
        expect(explicit.strip.population).toBe(POPULATION)
      }
    })
  })
  it('pinned metric members do not drift during release switching; context-pinned metric detail reads retained snapshot or returns stale_context 409', async () => {
    await withReleaseSelectionHarness(expectPinnedMetricRetention)
  })
  it('legacy stale release selection returns 409 without changing its error code', async () => {
    await withReleaseSelectionHarness(async ({ startFixture }) => {
      const { base } = await startFixture('25.12')
      const response = await fetch(`${base}/api/metrics/change-spread?release=25.12`)
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ error: 'stale_release_selection' })
      const cell = await fetch(`${base}/api/metrics/change-spread/cell?cellId=x&release=25.12`)
      expect(cell.status).toBe(409)
      expect(await cell.json()).toEqual({ error: 'stale_release_selection' })
    })
  })
})
