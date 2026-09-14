import { describe, expect, it } from 'vitest'
import { publishReleaseBundle, readReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { withReleaseBundlePublication } from './fixtures/releaseBundle.mjs'

describe('release bundle publication', () => {
  it('keeps the prior pointer when the pre-publication freshness check races', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const complete = input('25.12', 'r1', 12)
      await publishReleaseBundle(complete)
      await expect(publishReleaseBundle({
        ...complete, version: 'r2',
        artifacts: { ...complete.artifacts, 'analytics.json': { metrics: [{ metricId: 'volume', value: 99 }] } },
        verify: async () => { throw new Error('lineage changed during ingest') },
      })).rejects.toThrow('lineage changed during ingest')
      await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
        version: 'r1', artifacts: { 'analytics.json': { metrics: [{ value: 12 }] } },
      })
    })
  })

  it('keeps selected same-version bytes intact when a conflicting candidate fails verification', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const complete = input('25.12', 'r1', 12)
      await publishReleaseBundle(complete)
      await expect(publishReleaseBundle({
        ...complete,
        artifacts: { ...complete.artifacts, 'analytics.json': { metrics: [{ metricId: 'volume', value: 99 }] } },
        verify: async () => { throw new Error('stale input') },
      })).rejects.toThrow(/version conflict|stale input/)
      await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
        version: 'r1', artifacts: { 'analytics.json': { metrics: [{ value: 12 }] } },
      })
    })
  })

  it('returns explicit not-collected status instead of falling back to another release', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const complete = input('25.12', 'r1', 12)
      await publishReleaseBundle(complete)
      await expect(readReleaseBundle(complete.snapshotRoot, '25.08')).resolves.toEqual({
        availability: 'not-collected', release: '25.08', version: null, artifacts: {},
      })
    })
  })

  it('failed required inventory does not replace last readable selection', async () => {
    await withReleaseBundlePublication(async ({ snapshotRoot, capturedInput }) => {
      const root = snapshotRoot()
      await publishReleaseBundle(capturedInput(root))
      await publishReleaseBundle({
        snapshotRoot: root, release: '25.12', version: 'attempt-r2', availability: 'failed',
        artifacts: { 'acquisition.json': { status: 'failed', reason: 'truncated-required-inventory' } },
      })
      await expect(readReleaseBundle(root, '25.12')).resolves.toMatchObject({
        version: 'captured-r1', availability: 'partial',
        lastAttempt: { version: 'attempt-r2', availability: 'failed', selected: false },
        artifacts: { 'features.json': { features: [{ key: 'F12-A' }, { key: 'F12-B' }] } },
      })
    })
  })

  it('does not select a failed required inventory when no readable version exists', async () => {
    await withReleaseBundlePublication(async ({ snapshotRoot }) => {
      const root = snapshotRoot()
      await publishReleaseBundle({
        snapshotRoot: root, release: '25.12', version: 'attempt-r1', availability: 'failed',
        artifacts: { 'acquisition.json': { status: 'failed', reason: 'truncated-required-inventory' } },
      })
      await expect(readReleaseBundle(root, '25.12')).resolves.toEqual({
        availability: 'not-collected', release: '25.12', version: null, artifacts: {},
        lastAttempt: {
          schemaVersion: 'customer-defect-trends-release-bundle/v2', version: 'attempt-r1',
          availability: 'failed', selected: false,
        },
      })
    })
  })
})
