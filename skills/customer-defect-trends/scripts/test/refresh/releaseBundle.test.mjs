import { describe, expect, it } from 'vitest'
import { existsSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { publishReleaseBundle, readReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { withReleaseBundlePublication } from './fixtures/releaseBundle.mjs'

describe('release bundle publication', () => {
  it('publishes one validated version atomically and reads only its selected release', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const first = input('25.12', 'r1', 12)
      const second = { ...input('25.11', 'r1', 11), snapshotRoot: first.snapshotRoot }
      await publishReleaseBundle(first)
      await publishReleaseBundle(second)
      await expect(readReleaseBundle(first.snapshotRoot, '25.12')).resolves.toMatchObject({
        availability: 'full-inventory',
        artifacts: { 'analytics.json': { metrics: [{ value: 12 }] } },
      })
      await expect(readReleaseBundle(first.snapshotRoot, '25.11')).resolves.toMatchObject({
        artifacts: { 'analytics.json': { metrics: [{ value: 11 }] } },
      })
    })
  })

  it('keeps the prior complete pointer when candidate validation fails', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const complete = input('25.12', 'r1', 12)
      await publishReleaseBundle(complete)
      await expect(publishReleaseBundle({
        ...complete, version: 'r2', artifacts: { 'analytics.json': undefined },
      })).rejects.toThrow(/release bundle/i)
      await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
        version: 'r1', artifacts: { 'analytics.json': { metrics: [{ value: 12 }] } },
      })
    })
  })

  it('retains the last complete selection while storing a partial candidate for diagnosis', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const complete = input('25.12', 'r1', 12)
      await publishReleaseBundle(complete)
      await publishReleaseBundle({
        ...complete, version: 'r2', availability: 'partial',
        artifacts: { ...complete.artifacts, 'analytics.json': { metrics: [{ metricId: 'volume', value: 99 }] } },
      })
      await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
        version: 'r1', artifacts: { 'analytics.json': { metrics: [{ value: 12 }] } },
      })
      expect(existsSync(join(complete.snapshotRoot, 'cohorts', '25.12', 'bundles', 'r2', 'manifest.json'))).toBe(true)
    })
  })

  it('reads an exact published version after the current pointer advances', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const first = input('25.12', 'r1', 12)
      await publishReleaseBundle(first)
      await publishReleaseBundle({
        ...first, version: 'r2',
        artifacts: { ...first.artifacts, 'analytics.json': { metrics: [{ metricId: 'volume', value: 99 }] } },
      })
      await expect(readReleaseBundle(first.snapshotRoot, '25.12', 'r1')).resolves.toMatchObject({
        version: 'r1', artifacts: { 'analytics.json': { metrics: [{ value: 12 }] } },
      })
      await expect(readReleaseBundle(first.snapshotRoot, '25.12', 'missing')).resolves.toMatchObject({
        availability: 'failed', version: 'missing', artifacts: {},
      })
    })
  })

  it('rejects null artifacts and treats a missing selected artifact as failed', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const complete = input('25.12', 'r1', 12)
      await expect(publishReleaseBundle({
        ...complete, version: 'r2', artifacts: { ...complete.artifacts, 'analytics.json': null },
      })).rejects.toThrow('artifacts must be collected')
      await publishReleaseBundle(complete)
      unlinkSync(join(complete.snapshotRoot, 'cohorts', '25.12', 'bundles', 'r1', 'analytics.json'))
      await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
        availability: 'failed', artifacts: {},
      })
    })
  })

  it('does not mistake a legitimate missing:true artifact payload for an absent file', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const complete = input('25.12', 'r1', 12)
      complete.artifacts['findings.json'] = { missing: true }
      await publishReleaseBundle(complete)
      await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
        availability: 'full-inventory', artifacts: { 'findings.json': { missing: true } },
      })
    })
  })

  it('corrupt required artifact is not a valid empty release', async () => {
    await withReleaseBundlePublication(async ({ input }) => {
      const complete = input('25.12', 'r1', 12)
      await publishReleaseBundle(complete)
      writeFileSync(join(complete.snapshotRoot, 'cohorts', '25.12', 'bundles', 'r1', 'features.json'), '{')
      await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
        availability: 'failed', release: '25.12', version: 'r1', artifacts: {},
      })
    })
  })
})
