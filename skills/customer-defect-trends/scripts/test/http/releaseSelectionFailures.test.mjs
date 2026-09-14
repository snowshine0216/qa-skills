import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { writeLineage } from '../../lib/introduction/lineage.mjs'
import { managerProjectionPath } from '../../lib/projection/write.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import {
  SNAPSHOT_ID, identityOf, persistedProjection, publishRelease, readManager, withReleaseSelectionHarness,
} from './fixtures/releaseSelection.mjs'

describe('persisted release selection contract', () => {
  it('corrupt required artifact is not a valid empty release', async () => {
    await withReleaseSelectionHarness(async ({ startFixture }) => {
      const { base, outputRoot } = await startFixture('25.12')
      const { rmSync } = await import('node:fs')
      rmSync(join(snapshotDir(outputRoot, SNAPSHOT_ID), 'cohorts', '25.12', 'bundles', 'bundle-25.12', 'features.json'))
      const body = await readManager(base, '?release=25.12')
      expect(body).toMatchObject({ availability: 'failed', readiness: { inventory: { readable: false } } })
      expect(body.features.rows).toEqual([])
      expect(body.releaseDescriptors.find((row) => row.featureRelease === '25.12')).toMatchObject({
        availability: 'failed', featureCount: null,
      })
    })
  })
  it('failed required inventory does not replace last readable selection', async () => {
    await withReleaseSelectionHarness(async ({ startFixture }) => {
      const { base, outputRoot } = await startFixture('25.12')
      const root = snapshotDir(outputRoot, SNAPSHOT_ID)
      await publishRelease(root, '25.12', SNAPSHOT_ID, { version: 'failed-attempt', availability: 'failed' })
      expect(identityOf(await readManager(base, '?release=25.12'))).toMatchObject({ bundleVersion: 'bundle-25.12' })
    })
  })
  it('stale empty projection does not hide a valid persisted legacy Feature census', async () => {
    await withReleaseSelectionHarness(async ({ startFixture }) => {
      const { base, outputRoot } = await startFixture('25.12', ['25.08', '25.11'])
      const root = snapshotDir(outputRoot, SNAPSHOT_ID)
      await writeJsonAtomic(managerProjectionPath(root), {
        ...persistedProjection('25.12'), features: { release: '25.12', rows: [], releases: ['25.12'] },
      })
      await writeJsonAtomic(join(root, 'cohorts', '25.12', 'features.json'), {
        release: '25.12', features: [{ key: 'F12-A' }, { key: 'F12-B' }],
      })
      const body = await readManager(base, '?release=25.12')
      expect(body.releaseDescriptors.find((row) => row.featureRelease === '25.12')).toMatchObject({
        availability: 'migration-required', featureCount: 2,
      })
      expect(body.features.rows).toEqual([])
      await writeJsonAtomic(join(root, 'cohorts', '25.12', 'features.json'), {
        release: '25.11', features: [{ key: 'F12-A' }],
      })
      expect((await readManager(base, '?release=25.12')).releaseDescriptors
        .find((row) => row.featureRelease === '25.12')).toMatchObject({ availability: 'failed', featureCount: null })
      await writeJsonAtomic(join(root, 'cohorts', '25.12', 'features.json'), {
        release: '25.12', features: [{ key: 'F12-A' }, { key: 'F12-A' }],
      })
      expect((await readManager(base, '?release=25.12')).releaseDescriptors
        .find((row) => row.featureRelease === '25.12')).toMatchObject({ availability: 'failed', featureCount: null })
    })
  })
  it('release descriptors count validated bundle members instead of stale projection rows', async () => {
    await withReleaseSelectionHarness(async ({ startFixture }) => {
      const { base, outputRoot } = await startFixture('25.12')
      const root = snapshotDir(outputRoot, SNAPSHOT_ID)
      await writeJsonAtomic(managerProjectionPath(root), {
        ...persistedProjection('25.12'),
        features: { release: '25.12', rows: [{ key: 'STALE-1', release: '25.12' }], releases: ['25.12'] },
      })
      const body = await readManager(base, '?release=25.12')
      expect(body.releaseDescriptors.find((row) => row.featureRelease === '25.12')).toMatchObject({
        availability: 'full-inventory', featureCount: 2,
      })
      expect(body.features).toMatchObject({
        releases: ['25.08', '25.11', '25.12'],
        availability: 'full-inventory', bundleVersion: 'bundle-25.12', featureCount: 2,
        readiness: { inventory: { readable: true, certified: true } },
        context: body.context,
        descriptor: { featureRelease: '25.12', featureCount: 2 },
      })
    })
  })
  it('actual lineage-only releases remain distinct from empty uncollected cohort directories', async () => {
    await withReleaseSelectionHarness(async ({ startFixture }) => {
      const { base, outputRoot } = await startFixture('25.12', ['25.08', '25.11'])
      const root = snapshotDir(outputRoot, SNAPSHOT_ID)
      await writeLineage(root, { key: 'BCIN-2506', source: { kind: 'feature', id: 'BCIN-2506', release: '25.06' } })
      mkdirSync(join(root, 'cohorts', '25.07'), { recursive: true })
      const body = await readManager(base, '?release=25.12')
      expect(body.releaseDescriptors.find((row) => row.featureRelease === '25.06')).toMatchObject({
        availability: 'lineage-only', featureCount: null,
      })
      expect(body.releaseDescriptors.find((row) => row.featureRelease === '25.07')).toMatchObject({
        availability: 'not-collected', featureCount: null,
      })
    })
  })
  it('pinned Feature metadata stays bound to the requested retained bundle', async () => {
    await withReleaseSelectionHarness(async ({ startFixture }) => {
      const { base, outputRoot } = await startFixture('25.12', ['25.08', '25.11'])
      const root = snapshotDir(outputRoot, SNAPSHOT_ID)
      await publishRelease(root, '25.12', SNAPSHOT_ID, { version: 'b1', members: ['F12-A'] })
      await publishRelease(root, '25.12', SNAPSHOT_ID, { version: 'b2', members: ['F12-A', 'F12-B'] })
      const retained = await readManager(base, '?release=25.12&bundleVersion=b1')
      expect(retained.features.rows.map((row) => row.key)).toEqual(['F12-A'])
      expect(retained.features).toMatchObject({
        bundleVersion: 'b1', featureCount: 1, context: { bundleVersion: 'b1' },
        source: { snapshotId: SNAPSHOT_ID }, descriptor: { bundleVersion: 'b1', featureCount: 1 },
      })
      const context = encodeURIComponent(JSON.stringify(retained.context))
      const contextPinned = await readManager(base, `?release=25.12&bundleVersion=b1&context=${context}`)
      expect(contextPinned.features).toMatchObject({
        rows: [{ key: 'F12-A' }], bundleVersion: 'b1', featureCount: 1,
        context: retained.context, source: { snapshotId: SNAPSHOT_ID },
      })
    })
  })
})
