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
it('recovers an interrupted derived swap before retrying verification', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    await verifyReviewReplay({ outputDir: root })
    const stageName = safeStageName
    const stage = join(root, stageName)
    await mkdir(stage)
    await rename(join(root, 'derived'), join(stage, 'prior-derived'))
    await mkdir(join(root, 'derived'))
    await writeFile(join(root, 'derived', 'partial'), 'interrupted new transaction')
    await json(join(root, '.verification-transaction.json'), { schema: 'qa-plan-review-transaction/v1', stage: stageName,
      new_receipt_sha256: sha256('never published'), prior_receipt_present: true })

    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
    expect(await readFile(join(root, 'derived', 'qa_plan_final.md'), 'utf8')).toBe(canonical)
    await expect(readFile(join(root, 'derived', 'partial'))).rejects.toThrow()
    await expect(readFile(join(root, '.verification-transaction.json'))).rejects.toThrow()
    await expect(readFile(stage)).rejects.toThrow()
  })

it.each([
    ['traversal stage', '../../target', 'valid'],
    ['absolute stage', '/tmp/verification-external-target', 'valid'],
    ['symlink stage', safeStageName, 'symlink'],
    ['symlink prior derived', safeStageName, 'backup-symlink'],
    ['symlink current derived', safeStageName, 'current-symlink'],
    ['malformed JSON', safeStageName, 'malformed'],
    ['wrong schema', safeStageName, 'schema'],
  ])('fails closed without filesystem mutation for a %s journal', async (_label, stageName, mode) => {
    const root = await workspace()
    const external = await mkdtemp(join(tmpdir(), 'journal-external-'))
    const sentinel = join(external, 'sentinel')
    await writeFile(sentinel, 'untouched')
    const directStage = join(root, safeStageName)
    if (mode === 'symlink') await symlink(external, directStage, 'dir')
    else if (['backup-symlink', 'current-symlink', 'malformed', 'schema'].includes(mode)) await mkdir(directStage)
    if (mode === 'backup-symlink') await symlink(external, join(directStage, 'prior-derived'), 'dir')
    if (mode === 'current-symlink') await symlink(external, join(root, 'derived'), 'dir')
    const journalPath = join(root, '.verification-transaction.json')
    if (mode === 'malformed') await writeFile(journalPath, '{bad journal')
    else await json(journalPath, { schema: mode === 'schema' ? 'wrong-schema' : 'qa-plan-review-transaction/v1', stage: stageName,
      new_receipt_sha256: 'b'.repeat(64), prior_receipt_present: false })
    const journalBefore = await readFile(journalPath)
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/verification transaction journal|VERIFICATION_JOURNAL/i)
    expect(await readFile(sentinel, 'utf8')).toBe('untouched')
    expect(await readFile(journalPath)).toEqual(journalBefore)
    await expect(lstat(join(root, '.verification-lock.sqlite'))).rejects.toThrow()
    await expect(lstat(join(root, '.verification.lock'))).rejects.toThrow()
    if (['symlink', 'backup-symlink', 'current-symlink', 'malformed', 'schema'].includes(mode)) expect(await lstat(directStage)).toBeTruthy()
  })

it('does not rewrite an existing history identity when derived bytes conflict', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    await verifyReviewReplay({ outputDir: root })
    await verifyReviewReplay({ outputDir: root })
    const [historyKey] = await readdir(join(root, 'history'))
    const receiptBefore = await readFile(join(root, 'history', historyKey, 'verification.json'))
    const planBefore = await readFile(join(root, 'history', historyKey, 'derived', 'qa_plan_final.md'))

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/ARCHIVE_CONFLICT/)

    expect(await readFile(join(root, 'history', historyKey, 'verification.json'))).toEqual(receiptBefore)
    expect(await readFile(join(root, 'history', historyKey, 'derived', 'qa_plan_final.md'))).toEqual(planBefore)
  })
})
