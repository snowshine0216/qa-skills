import { open, mkdir, readFile, rename, stat, lstat, unlink, writeFile } from 'node:fs/promises'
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

  it('two concurrent acquires after a released lease cannot share one fence token', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'lease-race-'))
    const segments = [await seedSegment(outputDir)]
    await publishProjection({
      outputDir, segments, reduce, sourcePolicyVersion: 'v2', versionBundleId: 'bundle-1',
      ownerId: 'publisher-a', pid: 11, deps: fsDeps({ isProcessAlive: (pid) => pid === 11 }),
    })
    const released = JSON.parse(await readFile(join(outputDir, 'lease.json'), 'utf8'))
    expect(released.released).toBe(true)
    let seen = 0
    let releaseGate
    const gate = new Promise((resolve) => { releaseGate = resolve })
    const overlapDeps = () => fsDeps({
      readFile: async (path, encoding) => {
        const text = await readFile(path, encoding)
        if (String(path).endsWith('lease.json')) {
          seen += 1
          if (seen === 2) releaseGate()
          await gate
        }
        return text
      },
    })
    const settled = await Promise.allSettled([
      acquireProjectionLease({ outputDir, ownerId: 'run-once', pid: 21, deps: overlapDeps() }),
      acquireProjectionLease({ outputDir, ownerId: 'serve', pid: 22, deps: overlapDeps() }),
    ])
    const won = settled.filter((item) => item.status === 'fulfilled').map((item) => item.value)
    expect(won).toHaveLength(1)
    expect(settled.filter((item) => item.status === 'rejected')).toHaveLength(1)
    expect(won[0].fenceToken).not.toBe(released.fenceToken)
    const loser = won[0].ownerId === 'run-once' ? { ownerId: 'serve', pid: 22 } : { ownerId: 'run-once', pid: 21 }
    await expect(publishProjection({
      outputDir, segments, reduce, sourcePolicyVersion: 'v2', versionBundleId: 'bundle-1',
      ...loser, deps: fsDeps(),
    })).rejects.toThrow('Projection lease is held by a live owner')
  })

  it('overlapped acquires against a leftover dead claim cannot share one fence', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'lease-leftover-'))
    const segments = [await seedSegment(outputDir)]
    await publishProjection({
      outputDir, segments, reduce, sourcePolicyVersion: 'v2', versionBundleId: 'bundle-1',
      ownerId: 'publisher-a', pid: 11, deps: fsDeps({ isProcessAlive: (pid) => pid === 11 }),
    })
    const released = JSON.parse(await readFile(join(outputDir, 'lease.json'), 'utf8'))
    const leftoverToken = String(Number(released.fenceToken) + 1)
    const leftoverPath = join(outputDir, `lease.fence.${leftoverToken}`)
    await writeFile(leftoverPath, `${JSON.stringify({
      ownerId: 'crashed', pid: 99, fenceToken: leftoverToken,
    })}\n`)
    let seen = 0
    let releaseReads
    const readsReady = new Promise((resolve) => { releaseReads = resolve })
    let firstClaimed
    const claimed = new Promise((resolve) => { firstClaimed = resolve })
    let unlinked = false
    const overlapDeps = () => fsDeps({
      isProcessAlive: (pid) => pid !== 99,
      readFile: async (path, encoding) => {
        const text = await readFile(path, encoding)
        if (String(path) === leftoverPath) {
          seen += 1
          if (seen === 2) releaseReads()
          await readsReady
        }
        return text
      },
      unlink: async (path) => {
        if (String(path) !== leftoverPath) return unlink(path)
        if (!unlinked) {
          unlinked = true
          return unlink(path)
        }
        await claimed
        return unlink(path)
      },
      writeFile: async (path, data, options) => {
        const result = await writeFile(path, data, options)
        if (String(path) === leftoverPath && options?.flag === 'wx') firstClaimed()
        return result
      },
    })
    const publish = (ownerId, pid) => publishProjection({
      outputDir, segments, reduce, sourcePolicyVersion: 'v2', versionBundleId: 'bundle-1',
      ownerId, pid, deps: overlapDeps(),
    })
    const settled = await Promise.allSettled([publish('run-once', 21), publish('serve', 22)])
    expect(settled.filter((item) => item.status === 'fulfilled')).toHaveLength(1)
    expect(settled.filter((item) => item.status === 'rejected')).toHaveLength(1)
  })
})
