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
it.each(['history-root', 'digest-leaf', 'verification-leaf'])(
    'rejects hostile %s archive symlinks without touching external files', async (mode) => {
      const root = await workspace()
      const external = await mkdtemp(join(tmpdir(), 'history-symlink-external-'))
      const sentinel = join(external, 'sentinel')
      await writeFile(sentinel, 'untouched')
      const malformedPrior = '{hostile archive prior\n'
      const archiveKey = sha256(malformedPrior)
      if (mode === 'history-root') await symlink(external, join(root, 'history'), 'dir')
      else {
        await mkdir(join(root, 'history'))
        if (mode === 'digest-leaf') await symlink(external, join(root, 'history', archiveKey), 'dir')
        else {
          await mkdir(join(root, 'history', archiveKey))
          await symlink(sentinel, join(root, 'history', archiveKey, 'verification.json'))
        }
      }
      await writeFile(join(root, 'verification.json'), malformedPrior)
      const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")

      await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow()
      expect(await readFile(sentinel, 'utf8')).toBe('untouched')
      expect(await readdir(external)).toEqual(['sentinel'])
      expect(await readFile(join(root, 'verification.json'), 'utf8')).toBe(malformedPrior)
    },
  )

it('rejects a hostile transaction history root without changing the prior transaction', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    await verifyReviewReplay({ outputDir: root })
    const receiptBefore = await readFile(join(root, 'verification.json'))
    const derivedBefore = await readFile(join(root, 'derived', 'qa_plan_final.md'))
    const external = await mkdtemp(join(tmpdir(), 'transaction-history-external-'))
    await writeFile(join(external, 'sentinel'), 'untouched')
    await symlink(external, join(root, 'history'), 'dir')

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/history|archive|symlink|directory/i)
    expect(await readdir(external)).toEqual(['sentinel'])
    expect(await readFile(join(root, 'verification.json'))).toEqual(receiptBefore)
    expect(await readFile(join(root, 'derived', 'qa_plan_final.md'))).toEqual(derivedBefore)
  })

it('halts on an unreadable prior receipt without overwriting it or moving derived evidence', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    await verifyReviewReplay({ outputDir: root })
    const receiptPath = join(root, 'verification.json')
    const receiptBefore = await readFile(receiptPath)
    const derivedBefore = await readFile(join(root, 'derived', 'qa_plan_final.md'))
    await chmod(receiptPath, 0)
    try {
      await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/EACCES|permission denied/i)
    } finally {
      await chmod(receiptPath, 0o600)
    }
    expect(await readFile(receiptPath)).toEqual(receiptBefore)
    expect(await readFile(join(root, 'derived', 'qa_plan_final.md'))).toEqual(derivedBefore)
  })

it.each(derivedArtifacts)('leaves the prior transaction untouched when staging %s fails', async (artifact) => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    await verifyReviewReplay({ outputDir: root })
    const receiptBefore = await readFile(join(root, 'verification.json'))
    const derivedBefore = await Promise.all(derivedArtifacts.map((name) => readFile(join(root, 'derived', name))))
    const historyBefore = await readdir(join(root, 'history')).catch((error) => error?.code === 'ENOENT' ? [] : Promise.reject(error))

    await expect(verifyReviewReplay({ outputDir: root, hooks: { beforeDerivedWrite(name) {
      if (name === artifact) throw new Error(`INJECTED_DERIVED_WRITE_FAILURE: ${name}`)
    } } })).rejects.toThrow(`INJECTED_DERIVED_WRITE_FAILURE: ${artifact}`)

    expect(await readFile(join(root, 'verification.json'))).toEqual(receiptBefore)
    const derivedAfter = await Promise.all(derivedArtifacts.map((name) => readFile(join(root, 'derived', name))))
    expect(derivedAfter).toEqual(derivedBefore)
    expect(await readdir(join(root, 'history')).catch((error) => error?.code === 'ENOENT' ? [] : Promise.reject(error))).toEqual(historyBefore)
    expect((await readdir(root)).filter((name) => name.startsWith('.verification-stage-'))).toEqual([])
    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
  })

it('rejects a concurrent verifier before it can mutate the output', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    let releaseFirst
    let signalEntered
    const entered = new Promise((resolve) => { signalEntered = resolve })
    const hold = new Promise((resolve) => { releaseFirst = resolve })
    const first = verifyReviewReplay({ outputDir: root, hooks: { afterLockAcquired() {
      signalEntered()
      return hold
    } } })
    await entered

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/VERIFICATION_LOCKED/)
    await expect(readFile(join(root, 'verification.json'))).rejects.toThrow()
    await expect(readFile(join(root, 'derived', 'qa_plan_final.md'))).rejects.toThrow()

    releaseFirst()
    expect((await first).status).toBe('mechanical_pass')
  })

it('fails closed on a legacy ownerless lock directory', async () => {
    const root = await workspace()
    await mkdir(join(root, '.verification.lock'))
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/VERIFICATION_LOCK_LEGACY_OWNERLESS/)
    await expect(readFile(join(root, 'verification.json'))).rejects.toThrow()
    await expect(readFile(join(root, 'derived', 'qa_plan_final.md'))).rejects.toThrow()
  })

it('fails closed on malformed atomic lock bytes', async () => {
    const root = await workspace()
    const lock = join(root, '.verification.lock')
    await writeFile(lock, '{bad lock')
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/VERIFICATION_LOCK_CORRUPT/)
    expect(await readFile(lock, 'utf8')).toBe('{bad lock')
    await expect(readFile(join(root, 'verification.json'))).rejects.toThrow()
  })

it.each(['../escape', 'slash/value', `unicode∕separator`, 'a'.repeat(500)])(
    'rejects unsafe lock owner token %s without deriving a quarantine path', async (token) => {
      const root = await workspace()
      const external = await mkdtemp(join(tmpdir(), 'lock-token-external-'))
      const sentinel = join(external, 'sentinel')
      await writeFile(sentinel, 'untouched')
      let deadPid = 890000
      while (true) {
        try { process.kill(deadPid, 0); deadPid += 1 } catch (error) {
          if (error?.code === 'ESRCH') break
          throw error
        }
      }
      await json(join(root, '.verification.lock'), { schema: 'qa-plan-review-verification-lock/v1', pid: deadPid,
        hostname: hostname(), token, started_at: '2026-09-20T00:00:00.000Z' })
      const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")

      await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/VERIFICATION_LOCK_CORRUPT/)
      expect(await readFile(sentinel, 'utf8')).toBe('untouched')
      await expect(lstat(join(root, '.verification-stale-locks'))).rejects.toThrow()
    },
  )
})
