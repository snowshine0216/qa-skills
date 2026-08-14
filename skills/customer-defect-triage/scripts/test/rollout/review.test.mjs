import { chmod, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { sha256 } from '../../lib/sha256.mjs'
import {
  approveCutover, captureRolloutPhase, rehearseRollback, reviewRollback, reviewRolloutPhase,
} from '../../lib/rollout/index.mjs'
import { PRESERVED_FIELDS, oid, readJson, seedRealInputs, tempDir, tree, writeJson } from './fixtures.mjs'

const deps = { currentCommit: () => oid, currentTree: () => tree }

const capture = (seed, phase, extra = {}) => captureRolloutPhase({
  phase,
  mode: phase === 'shadow' ? 'observe-only' : 'mutation-and-delivery',
  exactCommit: oid,
  versionBundlePath: seed.paths.bundle,
  scopePath: seed.paths[phase].scope,
  windowPath: seed.paths[phase].window,
  outputPath: seed.paths[phase].evidence,
  ...extra,
}, deps)

const seedThrough = async (label, stopAfter) => {
  const seed = await seedRealInputs(await tempDir(label))
  await capture(seed, 'shadow')
  if (stopAfter === 'shadow-evidence') return seed
  await reviewRolloutPhase({
    phase: 'shadow', evidencePath: seed.paths.shadow.evidence, approvedBy: 'xuyin',
    outputPath: seed.paths.shadow.approval,
  }, deps)
  if (stopAfter === 'shadow-approval') return seed
  await capture(seed, 'canary', { priorApprovalPath: seed.paths.shadow.approval })
  if (stopAfter === 'canary-evidence') return seed
  await reviewRolloutPhase({
    phase: 'canary', evidencePath: seed.paths.canary.evidence, approvedBy: 'xuyin',
    outputPath: seed.paths.canary.approval,
  }, deps)
  if (stopAfter === 'canary-approval') return seed
  await rehearseRollback({
    exactCommit: oid, versionBundlePath: seed.paths.bundle,
    canaryEvidencePath: seed.paths.canary.evidence, outputPath: seed.paths.rollback.receipt,
  }, deps)
  return seed
}

describe('review and approval records', () => {
  it('refuses to write an approval before evidence exists', async () => {
    const seed = await seedRealInputs(await tempDir('no-evidence'))
    await expect(reviewRolloutPhase({
      phase: 'shadow', evidencePath: seed.paths.shadow.evidence, approvedBy: 'xuyin',
      outputPath: seed.paths.shadow.approval,
    }, deps)).rejects.toThrow(/evidence/i)
  })

  it('requires approved-by xuyin and four distinct scopes', async () => {
    const seed = await seedThrough('scopes', 'shadow-evidence')
    await expect(reviewRolloutPhase({
      phase: 'shadow', evidencePath: seed.paths.shadow.evidence, approvedBy: 'not-xuyin',
      outputPath: seed.paths.shadow.approval,
    }, deps)).rejects.toThrow(/xuyin/)
    await reviewRolloutPhase({
      phase: 'shadow', evidencePath: seed.paths.shadow.evidence, approvedBy: 'xuyin',
      outputPath: seed.paths.shadow.approval,
    }, deps)
    const shadow = await readJson(seed.paths.shadow.approval)
    expect(shadow.approvalScope).toBe('real-rollout-shadow')
    expect(shadow.approvedBy).toBe('xuyin')
    expect(shadow.priorApprovalSha256s).toEqual([])
    expect(shadow.priorEvidenceSha256s).toEqual([])
    expect(shadow.evidenceSha256).toBe(sha256(await readFile(seed.paths.shadow.evidence, 'utf8')))
  })

  it('hash-binds later approvals to earlier evidence and approvals', async () => {
    const seed = await seedThrough('bind', 'canary-evidence')
    await reviewRolloutPhase({
      phase: 'canary', evidencePath: seed.paths.canary.evidence, approvedBy: 'xuyin',
      outputPath: seed.paths.canary.approval,
    }, deps)
    const shadowApproval = sha256(await readFile(seed.paths.shadow.approval, 'utf8'))
    const shadowEvidence = sha256(await readFile(seed.paths.shadow.evidence, 'utf8'))
    const canary = await readJson(seed.paths.canary.approval)
    expect(canary.approvalScope).toBe('real-rollout-canary')
    expect(canary.priorApprovalSha256s).toEqual([shadowApproval])
    expect(canary.priorEvidenceSha256s).toEqual([shadowEvidence])
    expect(canary.approvalScope).not.toBe((await readJson(seed.paths.shadow.approval)).approvalScope)
  })

  it('records all eight rollback preservation flags', async () => {
    const seed = await seedThrough('rollback', 'canary-approval')
    await rehearseRollback({
      exactCommit: oid, versionBundlePath: seed.paths.bundle,
      canaryEvidencePath: seed.paths.canary.evidence, outputPath: seed.paths.rollback.receipt,
    }, deps)
    const receipt = await readJson(seed.paths.rollback.receipt)
    expect(receipt.schemaVersion).toBe('customer-defect-triage/real-rollback-rehearsal-receipt/v1')
    expect(receipt.status).toBe('green')
    expect(receipt.canaryEvidenceSha256).toBe(sha256(await readFile(seed.paths.canary.evidence, 'utf8')))
    expect(PRESERVED_FIELDS.every((name) => receipt[name] === true)).toBe(true)
  })

  it('writes cutover closure zeros only after rollback approval exists', async () => {
    const seed = await seedThrough('cutover', 'canary-approval')
    await expect(approveCutover({
      exactCommit: oid, versionBundlePath: seed.paths.bundle,
      shadowEvidencePath: seed.paths.shadow.evidence, shadowApprovalPath: seed.paths.shadow.approval,
      canaryEvidencePath: seed.paths.canary.evidence, canaryApprovalPath: seed.paths.canary.approval,
      rollbackReceiptPath: seed.paths.rollback.receipt, rollbackApprovalPath: seed.paths.rollback.approval,
      approvedBy: 'xuyin', outputPath: seed.paths.cutover,
    }, deps)).rejects.toThrow(/rollback|evidence/i)
    await rehearseRollback({
      exactCommit: oid, versionBundlePath: seed.paths.bundle,
      canaryEvidencePath: seed.paths.canary.evidence, outputPath: seed.paths.rollback.receipt,
    }, deps)
    await reviewRollback({
      receiptPath: seed.paths.rollback.receipt, approvedBy: 'xuyin', outputPath: seed.paths.rollback.approval,
    }, deps)
    const rollbackApproval = await readJson(seed.paths.rollback.approval)
    expect(rollbackApproval.approvalScope).toBe('real-rollout-rollback-rehearsal')
    const cutover = await approveCutover({
      exactCommit: oid, versionBundlePath: seed.paths.bundle,
      shadowEvidencePath: seed.paths.shadow.evidence, shadowApprovalPath: seed.paths.shadow.approval,
      canaryEvidencePath: seed.paths.canary.evidence, canaryApprovalPath: seed.paths.canary.approval,
      rollbackReceiptPath: seed.paths.rollback.receipt, rollbackApprovalPath: seed.paths.rollback.approval,
      approvedBy: 'xuyin', outputPath: seed.paths.cutover,
    }, deps)
    const document = await readJson(cutover.path)
    expect(document.schemaVersion).toBe('customer-defect-triage/real-cutover-approval/v1')
    expect(document.approvalScope).toBe('real-rollout-cutover')
    expect(document.cutoverBlockerClosure).toEqual({
      unsafeMutationCount: 0, replayMismatchCount: 0, legacyNotifierOverlapCount: 0,
    })
    expect(document.priorApprovalSha256s).toEqual([
      sha256(await readFile(seed.paths.shadow.approval, 'utf8')),
      sha256(await readFile(seed.paths.canary.approval, 'utf8')),
      sha256(await readFile(seed.paths.rollback.approval, 'utf8')),
    ])
    expect(document.priorEvidenceSha256s).toEqual([
      sha256(await readFile(seed.paths.shadow.evidence, 'utf8')),
      sha256(await readFile(seed.paths.canary.evidence, 'utf8')),
      sha256(await readFile(seed.paths.rollback.receipt, 'utf8')),
    ])
  })

  it('does not invent rollback preservation when canary evidence is unexercised', async () => {
    const seed = await seedThrough('unexercised', 'canary-evidence')
    const evidence = await readJson(seed.paths.canary.evidence)
    await chmod(seed.paths.canary.evidence, 0o644)
    await writeJson(seed.paths.canary.evidence, { ...evidence, rereadConfirmedMutationCount: 0 })
    await expect(rehearseRollback({
      exactCommit: oid, versionBundlePath: seed.paths.bundle,
      canaryEvidencePath: seed.paths.canary.evidence, outputPath: seed.paths.rollback.receipt,
    }, deps)).rejects.toThrow(/mutation|exercis|preserved|evidence/i)
  })
})
