import { describe, expect, it } from 'vitest'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { releaseBundleVersionDir } from '../../lib/analytics/releaseBundle.mjs'
import { writeManagerProjection } from '../../lib/projection/write.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { restoreReleaseBundlePointer } from '../../lib/refresh/releaseBundleRollback.mjs'
import { withReleaseBundlePublication } from './fixtures/releaseBundle.mjs'

const artifactPath = (snapshotRoot, version, name) =>
  join(releaseBundleVersionDir(snapshotRoot, '25.12', version), name)

const artifactBytes = (snapshotRoot, version, name) => readFileSync(artifactPath(snapshotRoot, version, name))

async function publishReviewedPair(input) {
  const first = input('25.12', 'r1', 12)
  await publishReleaseBundle(first)
  const aAnalytics = artifactBytes(first.snapshotRoot, 'r1', 'analytics.json')
  await publishReleaseBundle({
    ...first,
    version: 'r2',
    artifacts: { ...first.artifacts, 'analytics.json': { metrics: [{ metricId: 'volume', value: 99 }] } },
  })
  return { snapshotRoot: first.snapshotRoot, aAnalytics }
}

async function readCurrentBundle(snapshotRoot) {
  return readReleaseBundle(snapshotRoot, '25.12')
}

const moveVersion = (snapshotRoot, fromRelease, fromVersion, toRelease, toVersion) => renameSync(
  releaseBundleVersionDir(snapshotRoot, fromRelease, fromVersion),
  releaseBundleVersionDir(snapshotRoot, toRelease, toVersion),
)

async function expectCurrentR2(snapshotRoot) {
  await expect(readCurrentBundle(snapshotRoot)).resolves.toMatchObject({
    version: 'r2', artifacts: { 'analytics.json': { metrics: [{ value: 99 }] } },
  })
}

describe('release bundle pointer restore', () => {
  it('restoreReleaseBundlePointer restores reviewed A after crash-before-swap and crash-after-swap', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const { snapshotRoot, aAnalytics } = await publishReviewedPair(input)
      await expect(readCurrentBundle(snapshotRoot)).resolves.toMatchObject({ version: 'r2' })
      await expect(restoreReleaseBundlePointer({
        snapshotRoot, release: '25.12', version: 'r1',
        verify: async () => { throw new Error('crash-before-swap') },
      })).rejects.toThrow('crash-before-swap')
      await expect(readCurrentBundle(snapshotRoot)).resolves.toMatchObject({
        version: 'r2', artifacts: { 'analytics.json': { metrics: [{ value: 99 }] } },
      })
      const restored = await restoreReleaseBundlePointer({ snapshotRoot, release: '25.12', version: 'r1' })
      expect(restored).toEqual({ release: '25.12', version: 'r1', previousVersion: 'r2', changed: true })
      await writeManagerProjection(snapshotRoot)
      const current = await readCurrentBundle(snapshotRoot)
      expect(current).toMatchObject({
        version: 'r1', artifacts: { 'analytics.json': { metrics: [{ metricId: 'volume', value: 12 }] } },
      })
      expect(current.artifacts['analytics.json']).not.toEqual({ metrics: [{ metricId: 'volume', value: 99 }] })
      expect(artifactBytes(snapshotRoot, 'r1', 'analytics.json').equals(aAnalytics)).toBe(true)
      await expect(restoreReleaseBundlePointer({
        snapshotRoot, release: '25.12', version: 'missing',
      })).rejects.toThrow(/unknown release bundle version/)
      await expect(readCurrentBundle(snapshotRoot)).resolves.toMatchObject({ version: 'r1' })
    })
  })

  it('restoreReleaseBundlePointer is idempotent and leaves A bytes unchanged', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const { snapshotRoot, aAnalytics } = await publishReviewedPair(input)
      const first = await restoreReleaseBundlePointer({ snapshotRoot, release: '25.12', version: 'r1' })
      expect(first).toMatchObject({ version: 'r1', previousVersion: 'r2', changed: true })
      const second = await restoreReleaseBundlePointer({ snapshotRoot, release: '25.12', version: 'r1' })
      expect(second).toEqual({ release: '25.12', version: 'r1', previousVersion: 'r1', changed: false })
      expect(artifactBytes(snapshotRoot, 'r1', 'analytics.json').equals(aAnalytics)).toBe(true)
      writeFileSync(artifactPath(snapshotRoot, 'r2', 'analytics.json'), '{}\n')
      await expect(restoreReleaseBundlePointer({
        snapshotRoot, release: '25.12', version: 'r2',
      })).rejects.toThrow(/digest|validation/i)
      await expect(readCurrentBundle(snapshotRoot)).resolves.toMatchObject({ version: 'r1' })
      expect(artifactBytes(snapshotRoot, 'r1', 'analytics.json').equals(aAnalytics)).toBe(true)
    })
  })

  it('rejects a manifest whose version differs from the requested directory', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const { snapshotRoot } = await publishReviewedPair(input)
      moveVersion(snapshotRoot, '25.12', 'r1', '25.12', 'bogus')

      await expect(restoreReleaseBundlePointer({
        snapshotRoot, release: '25.12', version: 'bogus',
      })).rejects.toThrow(/version identity mismatch/)
      await expectCurrentR2(snapshotRoot)
    })
  })

  it('rejects a manifest whose release differs from the requested release', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const { snapshotRoot } = await publishReviewedPair(input)
      const foreign = { ...input('25.13', 'foreign-r1', 13), snapshotRoot }
      await publishReleaseBundle(foreign)
      moveVersion(snapshotRoot, '25.13', 'foreign-r1', '25.12', 'foreign-r1')

      await expect(restoreReleaseBundlePointer({
        snapshotRoot, release: '25.12', version: 'foreign-r1',
      })).rejects.toThrow(/release identity mismatch/)
      await expectCurrentR2(snapshotRoot)
    })
  })
})
