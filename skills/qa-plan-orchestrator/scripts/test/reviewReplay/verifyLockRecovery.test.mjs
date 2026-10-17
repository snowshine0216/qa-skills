import { spawnSync } from 'node:child_process'
import { chmod, lstat, mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { executionScenariosFromPlan } from "../../lib/execution/executionPlanProjection.mjs"
import { buildSpineCoverageReceipt, canonicalJsonBytes, sha256 } from "../../lib/spineEvidence/spineCoverageReceipt.mjs"
import { NODE_TIMEOUT_MS } from "../../../../../test-support/childTimeouts.mjs"
import { malformed, canonical, derivedArtifacts, safeStageName, json, workspace } from "./fixtures/verification.mjs"

describe('review replay verification', () => {
it('reclaims an atomic lock only after proving its same-host owner is dead', async () => {
    const root = await workspace()
    const lock = join(root, '.verification.lock')
    let deadPid = 900000
    while (true) {
      try { process.kill(deadPid, 0); deadPid += 1 } catch (error) {
        if (error?.code === 'ESRCH') break
        throw error
      }
    }
    await json(lock, { schema: 'qa-plan-review-verification-lock/v1', pid: deadPid, hostname: hostname(),
      token: '11111111-1111-4111-8111-111111111111', started_at: '2026-09-20T00:00:00.000Z' })
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")

    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
    await expect(readFile(lock)).rejects.toThrow()
    expect((await readdir(join(root, '.verification-stale-locks'))).some((name) => name.startsWith('11111111-1111-4111-8111-111111111111-'))).toBe(true)
  })

it.each(['stale-root', 'provenance-leaf'])(
    'rejects a hostile %s symlink without moving the dead main lock', async (mode) => {
      const root = await workspace()
      const external = await mkdtemp(join(tmpdir(), 'stale-lock-external-'))
      const sentinel = join(external, 'sentinel')
      await writeFile(sentinel, 'untouched')
      let deadPid = 905000
      while (true) {
        try { process.kill(deadPid, 0); deadPid += 1 } catch (error) {
          if (error?.code === 'ESRCH') break
          throw error
        }
      }
      const owner = { schema: 'qa-plan-review-verification-lock/v1', pid: deadPid, hostname: hostname(),
        token: '55555555-5555-4555-8555-555555555555', started_at: '2026-09-20T00:00:00.000Z' }
      const ownerBytes = canonicalJsonBytes(owner)
      await writeFile(join(root, '.verification.lock'), ownerBytes)
      if (mode === 'stale-root') await symlink(external, join(root, '.verification-stale-locks'), 'dir')
      else {
        const staleRoot = join(root, '.verification-stale-locks')
        await mkdir(staleRoot)
        const quarantine = `${owner.token}-${sha256(ownerBytes)}.lock`
        await symlink(sentinel, join(staleRoot, `${quarantine}.provenance.json`))
      }
      const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")

      await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/stale|archive|symlink|regular|directory/i)
      expect(await readFile(sentinel, 'utf8')).toBe('untouched')
      expect(await readdir(external)).toEqual(['sentinel'])
      expect(await readFile(join(root, '.verification.lock'))).toEqual(Buffer.from(ownerBytes))
    },
  )

it('allows exactly one concurrent verifier to reclaim a proven-dead lock', async () => {
    const root = await workspace()
    let deadPid = 910000
    while (true) {
      try { process.kill(deadPid, 0); deadPid += 1 } catch (error) {
        if (error?.code === 'ESRCH') break
        throw error
      }
    }
    const owner = { schema: 'qa-plan-review-verification-lock/v1', pid: deadPid, hostname: hostname(),
      token: '22222222-2222-4222-8222-222222222222', started_at: '2026-09-20T00:00:00.000Z' }
    const ownerBytes = canonicalJsonBytes(owner)
    await writeFile(join(root, '.verification.lock'), ownerBytes)
    const staleObservations = await Promise.all([
      readFile(join(root, '.verification.lock')), readFile(join(root, '.verification.lock')),
    ])
    expect(staleObservations).toEqual([Buffer.from(ownerBytes), Buffer.from(ownerBytes)])
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    let acquired = 0
    let releaseWinner
    let signalWinner
    const winnerEntered = new Promise((resolve) => { signalWinner = resolve })
    const hold = new Promise((resolve) => { releaseWinner = resolve })
    const hooks = { afterLockAcquired() { acquired += 1; signalWinner(); return hold } }
    const settle = (promise) => promise.then((value) => ({ status: 'fulfilled', value }), (reason) => ({ status: 'rejected', reason }))
    const attempts = [settle(verifyReviewReplay({ outputDir: root, hooks })), settle(verifyReviewReplay({ outputDir: root, hooks }))]
    await winnerEntered
    const loser = await Promise.race(attempts)
    expect(loser.status).toBe('rejected')
    const liveOwner = JSON.parse(await readFile(join(root, '.verification.lock'), 'utf8'))
    expect(liveOwner.token).not.toBe(owner.token)
    expect(liveOwner.pid).toBe(process.pid)
    releaseWinner()
    const results = await Promise.all(attempts)

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(({ status }) => status === 'rejected')).toHaveLength(1)
    expect(acquired).toBe(1)
    const quarantine = join(root, '.verification-stale-locks', `22222222-2222-4222-8222-222222222222-${sha256(ownerBytes)}.lock`)
    expect(await readFile(quarantine)).toEqual(Buffer.from(ownerBytes))
    const provenance = JSON.parse(await readFile(`${quarantine}.provenance.json`, 'utf8'))
    expect(provenance).toMatchObject({ lock_sha256: sha256(ownerBytes), owner_token: '22222222-2222-4222-8222-222222222222' })
    await expect(readFile(join(root, '.verification.lock'))).rejects.toThrow()
    await expect(readFile(join(root, '.verification.lock.reclaim'))).rejects.toThrow()
  })

it('recovers a dead main lock with an orphaned legacy reclaim guard without wedging', async () => {
    const root = await workspace()
    let deadPid = 920000
    while (true) {
      try { process.kill(deadPid, 0); deadPid += 1 } catch (error) {
        if (error?.code === 'ESRCH') break
        throw error
      }
    }
    const owner = { schema: 'qa-plan-review-verification-lock/v1', pid: deadPid, hostname: hostname(),
      token: '33333333-3333-4333-8333-333333333333', started_at: '2026-09-20T00:00:00.000Z' }
    const guard = { token: '44444444-4444-4444-8444-444444444444', pid: deadPid }
    const guardBytes = canonicalJsonBytes(guard)
    await writeFile(join(root, '.verification.lock'), canonicalJsonBytes(owner))
    await writeFile(join(root, '.verification.lock.reclaim'), guardBytes)
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")

    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
    await expect(readFile(join(root, '.verification.lock.reclaim'))).rejects.toThrow()
    const archivedGuard = join(root, '.verification-stale-locks', `orphan-reclaim-${sha256(guardBytes)}.lock`)
    expect(await readFile(archivedGuard)).toEqual(Buffer.from(guardBytes))
    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
  })

it('automatically releases serialization when its owning process crashes', async () => {
    const root = await workspace()
    const crash = join(root, 'crash-serialization.mjs')
    await writeFile(crash, [
      "import { DatabaseSync } from 'node:sqlite'",
      'const database = new DatabaseSync(process.argv[2], { timeout: 0 })',
      "database.exec('BEGIN IMMEDIATE')",
      'process.exit(23)',
    ].join('\n'))
    const crashed = spawnSync(process.execPath, [crash, join(root, '.verification-lock.sqlite')], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(crashed.status).toBe(23)
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")

    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
  })
})
