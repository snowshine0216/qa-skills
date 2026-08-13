import { open, mkdir, readFile, rename, stat, lstat, writeFile } from 'node:fs/promises'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  acquireProjectionLease, recoverProjectionLease,
} from '../../lib/journal/lease.mjs'
import { appendJournalSegment } from '../../lib/journal/segment.mjs'
import { publishProjection } from '../../lib/projection/publisher.mjs'

const now = () => '2026-08-13T00:00:00.000Z'
const fsync = async (handle) => handle.sync()
const fsDeps = (overrides = {}) => ({
  open, fsync, stat, lstat, rename, mkdir, readFile, writeFile, now,
  isProcessAlive: () => true, ...overrides,
})
const reduce = () => ({ rows: [{ id: 'row-1' }], summaries: { n: 1 }, health: { ok: true } })

const seedSegment = async (root) => {
  const path = join(root, 'lifecycle.jsonl')
  await appendJournalSegment({ path, writerId: 'serve', event: { type: 'enter' }, deps: fsDeps() })
  return path
}

describe('projection lease', () => {
  it('live lease ownership rejects a competitor', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'lease-live-'))
    const first = await acquireProjectionLease({
      outputDir, ownerId: 'publisher-a', pid: 11, deps: fsDeps(),
    })
    await expect(acquireProjectionLease({
      outputDir, ownerId: 'publisher-b', pid: 22, deps: fsDeps(),
    })).rejects.toThrow('Projection lease is held by a live owner')
    expect(first.fenceToken).toEqual(expect.any(String))
    const lease = JSON.parse(await readFile(join(outputDir, 'lease.json'), 'utf8'))
    expect(lease.ownerId).toBe('publisher-a')
  })

  it('dead lease recovers by rebuild', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'lease-dead-'))
    const segments = [await seedSegment(outputDir)]
    const first = await publishProjection({
      outputDir, segments, reduce, sourcePolicyVersion: 'v2', versionBundleId: 'bundle-1',
      ownerId: 'publisher-a', pid: 11, deps: fsDeps({ isProcessAlive: (pid) => pid === 11 }),
    })
    await mkdir(join(outputDir, 'generations', '.partial.tmp'), { recursive: true })
    await writeFile(join(outputDir, 'generations', '.partial.tmp', 'projection.json'), '{"partial":true}\n')
    await acquireProjectionLease({
      outputDir, ownerId: 'dead-owner', pid: 99, deps: fsDeps({ isProcessAlive: () => false }),
    }).catch(() => undefined)
    await recoverProjectionLease({
      outputDir, ownerId: 'dead-owner', pid: 99, deps: fsDeps({ isProcessAlive: () => false }),
    }).catch(() => undefined)
    const rebuilt = await publishProjection({
      outputDir, segments, reduce, sourcePolicyVersion: 'v2', versionBundleId: 'bundle-1',
      ownerId: 'publisher-b', pid: 22, deps: fsDeps({ isProcessAlive: (pid) => pid === 22 }),
    })
    const manifest = JSON.parse(await readFile(join(outputDir, 'manifest.json'), 'utf8'))
    expect(manifest.generationId).toBe(rebuilt.generationId)
    expect(rebuilt.rows).toEqual(first.rows)
    expect(rebuilt.summaries).toEqual(first.summaries)
    expect(await readFile(join(outputDir, 'generations', first.generationId, 'projection.json'), 'utf8'))
      .toContain('"row-1"')
    await expect(readFile(join(outputDir, 'generations', '.partial.tmp', 'projection.json'), 'utf8'))
      .resolves.toContain('partial')
  })

  it('stale fence rejection', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'lease-stale-'))
    const first = await acquireProjectionLease({
      outputDir, ownerId: 'publisher-a', pid: 11, deps: fsDeps({ isProcessAlive: () => false }),
    })
    const recovered = await recoverProjectionLease({
      outputDir, ownerId: 'publisher-b', pid: 22, deps: fsDeps({ isProcessAlive: () => false }),
    })
    expect(recovered.fenceToken).not.toBe(first.fenceToken)
    await expect(publishProjection({
      outputDir, segments: [await seedSegment(outputDir)], reduce,
      sourcePolicyVersion: 'v2', versionBundleId: 'bundle-1',
      ownerId: 'publisher-a', pid: 11, fenceToken: first.fenceToken,
      deps: fsDeps({ isProcessAlive: () => true }),
    })).rejects.toThrow('Projection fence token is stale')
    expect(JSON.parse(await readFile(join(outputDir, 'lease.json'), 'utf8')).fenceToken)
      .toBe(recovered.fenceToken)
  })
})
