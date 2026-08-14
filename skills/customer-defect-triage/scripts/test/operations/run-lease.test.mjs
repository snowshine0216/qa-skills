import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { acquireRunLease, readRunLease, releaseRunLease } from '../../lib/operations/run-lease.mjs'
import { fsDeps, LATER, tempOutput } from './fixtures.mjs'

describe('run lease', () => {
  it('serializes one execution lease and rejects a live competitor', async () => {
    const outputDir = await tempOutput('lease-live')
    const first = await acquireRunLease({
      outputDir, ownerId: 'run-once', pid: 11, deps: fsDeps(),
    })
    await expect(acquireRunLease({
      outputDir, ownerId: 'run-once', pid: 22, deps: fsDeps({ isProcessAlive: () => true }),
    })).rejects.toThrow(/live/i)
    const lease = JSON.parse(await readFile(join(outputDir, 'run-lease.json'), 'utf8'))
    expect(lease.schemaVersion).toBe('customer-defect-triage/run-lease/v1')
    expect(lease.ownerId).toBe('run-once')
    expect(lease.pid).toBe(11)
    expect(lease.fenceToken).toEqual(expect.any(String))
    expect(first.released).toBe(false)
  })

  it('rejects stale wall-clock takeover while the owner is live', async () => {
    const outputDir = await tempOutput('lease-stale')
    await acquireRunLease({
      outputDir, ownerId: 'run-once', pid: 11, deps: fsDeps(),
    })
    await expect(acquireRunLease({
      outputDir, ownerId: 'later-tick', pid: 22,
      deps: fsDeps({ now: () => LATER, isProcessAlive: (pid) => pid === 11 }),
    })).rejects.toThrow(/live/i)
    const lease = await readRunLease(outputDir, fsDeps())
    expect(lease.ownerId).toBe('run-once')
    expect(lease.pid).toBe(11)
  })

  it('releases the lease so the next hourly tick can acquire it', async () => {
    const outputDir = await tempOutput('lease-release')
    const first = await acquireRunLease({
      outputDir, ownerId: 'run-once', pid: 11, deps: fsDeps(),
    })
    const released = await releaseRunLease({
      outputDir, fenceToken: first.fenceToken, deps: fsDeps(),
    })
    expect(released.released).toBe(true)
    const next = await acquireRunLease({
      outputDir, ownerId: 'run-once', pid: 22,
      deps: fsDeps({ isProcessAlive: (pid) => pid === 22 }),
    })
    expect(next.pid).toBe(22)
    expect(next.fenceToken).not.toBe(first.fenceToken)
  })
})
