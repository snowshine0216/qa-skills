import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  publishReleaseBundle,
  readReleaseBundle,
} from '../../lib/refresh/releaseBundle.mjs'

const dirs = []
const snapshotRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'cdt-release-bundle-'))
  dirs.push(root)
  return root
}

afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

const input = (release, version, value) => ({
  snapshotRoot: snapshotRoot(),
  release,
  version,
  availability: 'full-inventory',
  cohort: { snapshotId: 'snap-1', attributionRevision: 'lineage-a', definitionPolicy: 'policy-a', sourceDigests: { features: 'fixture-digest' }, observationWindow: { asOf: '2026-09-11T00:00:00.000Z', days: 90 } },
  artifacts: {
    'analytics.json': { metrics: [{ metricId: 'volume', value }] }, 'features.json': {}, 'prs.json': {},
    'pr-evidence.json': [], 'metric-reconciliation.json': {}, 'evidence-ledgers.json': {},
    'evidence-attempts.json': {}, 'findings.json': {}, 'prevention.json': {},
  },
})

describe('release bundle publication', () => {
  it('publishes one validated version atomically and reads only its selected release', async () => {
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

  it('keeps the prior complete pointer when candidate validation fails', async () => {
    const complete = input('25.12', 'r1', 12)
    await publishReleaseBundle(complete)
    await expect(publishReleaseBundle({
      ...complete,
      version: 'r2',
      artifacts: { 'analytics.json': undefined },
    })).rejects.toThrow(/release bundle/i)

    await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
      version: 'r1',
      artifacts: { 'analytics.json': { metrics: [{ value: 12 }] } },
    })
  })

  it('retains the last complete selection while storing a partial candidate for diagnosis', async () => {
    const complete = input('25.12', 'r1', 12)
    await publishReleaseBundle(complete)
    await publishReleaseBundle({
      ...complete,
      version: 'r2',
      availability: 'partial',
      artifacts: { ...complete.artifacts, 'analytics.json': { metrics: [{ metricId: 'volume', value: 99 }] } },
    })

    await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
      version: 'r1', artifacts: { 'analytics.json': { metrics: [{ value: 12 }] } },
    })
    expect(existsSync(join(
      complete.snapshotRoot, 'cohorts', '25.12', 'bundles', 'r2', 'manifest.json',
    ))).toBe(true)
  })

  it('reads an exact published version after the current pointer advances', async () => {
    const first = input('25.12', 'r1', 12)
    await publishReleaseBundle(first)
    await publishReleaseBundle({
      ...first,
      version: 'r2',
      artifacts: { ...first.artifacts, 'analytics.json': { metrics: [{ metricId: 'volume', value: 99 }] } },
    })

    await expect(readReleaseBundle(first.snapshotRoot, '25.12', 'r1')).resolves.toMatchObject({
      version: 'r1', artifacts: { 'analytics.json': { metrics: [{ value: 12 }] } },
    })
    await expect(readReleaseBundle(first.snapshotRoot, '25.12', 'missing')).resolves.toMatchObject({
      availability: 'failed', version: 'missing', artifacts: {},
    })
  })

  it('rejects null artifacts and treats a missing selected artifact as failed', async () => {
    const complete = input('25.12', 'r1', 12)
    await expect(publishReleaseBundle({
      ...complete,
      version: 'r2',
      artifacts: { ...complete.artifacts, 'analytics.json': null },
    })).rejects.toThrow('artifacts must be collected')
    await publishReleaseBundle(complete)
    unlinkSync(join(complete.snapshotRoot, 'cohorts', '25.12', 'bundles', 'r1', 'analytics.json'))
    await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
      availability: 'failed', artifacts: {},
    })
  })

  it('does not mistake a legitimate missing:true artifact payload for an absent file', async () => {
    const complete = input('25.12', 'r1', 12)
    complete.artifacts['findings.json'] = { missing: true }
    await publishReleaseBundle(complete)
    await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
      availability: 'full-inventory', artifacts: { 'findings.json': { missing: true } },
    })
  })

  it('keeps the prior pointer when the pre-publication freshness check races', async () => {
    const complete = input('25.12', 'r1', 12)
    await publishReleaseBundle(complete)
    await expect(publishReleaseBundle({
      ...complete,
      version: 'r2',
      artifacts: { ...complete.artifacts, 'analytics.json': { metrics: [{ metricId: 'volume', value: 99 }] } },
      verify: async () => { throw new Error('lineage changed during ingest') },
    })).rejects.toThrow('lineage changed during ingest')

    await expect(readReleaseBundle(complete.snapshotRoot, '25.12')).resolves.toMatchObject({
      version: 'r1', artifacts: { 'analytics.json': { metrics: [{ value: 12 }] } },
    })
  })

  it('keeps selected same-version bytes intact when a conflicting candidate fails verification', async () => {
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

  it('returns explicit not-collected status instead of falling back to another release', async () => {
    const complete = input('25.12', 'r1', 12)
    await publishReleaseBundle(complete)

    await expect(readReleaseBundle(complete.snapshotRoot, '25.08')).resolves.toEqual({
      availability: 'not-collected',
      release: '25.08',
      version: null,
      artifacts: {},
    })
  })
})
