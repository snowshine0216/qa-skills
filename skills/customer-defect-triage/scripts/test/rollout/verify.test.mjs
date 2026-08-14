import { chmod, readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sha256 } from '../../lib/sha256.mjs'
import {
  approveCutover, captureRolloutPhase, rehearseRollback, renderCanaryPayloads,
  renderRolloutDossier, reviewRollback, reviewRolloutPhase, verifyRealRollout,
} from '../../lib/rollout/index.mjs'
import { FIXTURE_PATH, oid, readJson, seedRealInputs, tempDir, tree, writeJson } from './fixtures.mjs'

const deps = { currentCommit: () => oid, currentTree: () => tree }

const completeRollout = async (label) => {
  const seed = await seedRealInputs(await tempDir(label))
  await captureRolloutPhase({
    phase: 'shadow', mode: 'observe-only', exactCommit: oid,
    versionBundlePath: seed.paths.bundle, scopePath: seed.paths.shadow.scope,
    windowPath: seed.paths.shadow.window, outputPath: seed.paths.shadow.evidence,
  }, deps)
  await reviewRolloutPhase({
    phase: 'shadow', evidencePath: seed.paths.shadow.evidence, approvedBy: 'xuyin',
    outputPath: seed.paths.shadow.approval,
  }, deps)
  await captureRolloutPhase({
    phase: 'canary', mode: 'mutation-and-delivery', exactCommit: oid,
    versionBundlePath: seed.paths.bundle, scopePath: seed.paths.canary.scope,
    windowPath: seed.paths.canary.window, outputPath: seed.paths.canary.evidence,
    priorApprovalPath: seed.paths.shadow.approval,
  }, deps)
  await reviewRolloutPhase({
    phase: 'canary', evidencePath: seed.paths.canary.evidence, approvedBy: 'xuyin',
    outputPath: seed.paths.canary.approval,
  }, deps)
  await rehearseRollback({
    exactCommit: oid, versionBundlePath: seed.paths.bundle,
    canaryEvidencePath: seed.paths.canary.evidence, outputPath: seed.paths.rollback.receipt,
  }, deps)
  await reviewRollback({
    receiptPath: seed.paths.rollback.receipt, approvedBy: 'xuyin', outputPath: seed.paths.rollback.approval,
  }, deps)
  await approveCutover({
    exactCommit: oid, versionBundlePath: seed.paths.bundle,
    shadowEvidencePath: seed.paths.shadow.evidence, shadowApprovalPath: seed.paths.shadow.approval,
    canaryEvidencePath: seed.paths.canary.evidence, canaryApprovalPath: seed.paths.canary.approval,
    rollbackReceiptPath: seed.paths.rollback.receipt, rollbackApprovalPath: seed.paths.rollback.approval,
    approvedBy: 'xuyin', outputPath: seed.paths.cutover,
  }, deps)
  return seed
}

describe('verifyRealRollout', () => {
  it('writes a green real verification bound to all four approvals', async () => {
    const seed = await completeRollout('verify')
    const result = await verifyRealRollout({
      expectedCommit: oid, versionBundlePath: seed.paths.bundle,
      realRoot: seed.paths.root, outputDir: seed.paths.verification,
    }, deps)
    const written = await readJson(join(seed.paths.verification, 'result.json'))
    expect(written).toEqual(result)
    expect(written).toMatchObject({
      schemaVersion: 'customer-defect-triage/real-rollout-verification/v1',
      candidateCommit: oid,
      candidateTree: tree,
      versionBundleSha256: seed.bundleSha,
      status: 'green',
      residualFindingCount: 0,
      nextStage: null,
    })
    expect(written.shadowApprovalSha256).toBe(sha256(await readFile(seed.paths.shadow.approval, 'utf8')))
    expect(written.canaryApprovalSha256).toBe(sha256(await readFile(seed.paths.canary.approval, 'utf8')))
    expect(written.rollbackApprovalSha256).toBe(sha256(await readFile(seed.paths.rollback.approval, 'utf8')))
    expect(written.cutoverApprovalSha256).toBe(sha256(await readFile(seed.paths.cutover, 'utf8')))
    expect(written.deliveryArtifactSha256s).toEqual(seed.deliveryShas)
    expect(written.cutoverBlockerClosure).toEqual({
      unsafeMutationCount: 0, replayMismatchCount: 0, legacyNotifierOverlapCount: 0,
    })
  })

  it('rejects fixture, simulation, and automated/A5 provenance', async () => {
    const seed = await completeRollout('verify-reject')
    await expect(verifyRealRollout({
      expectedCommit: oid, versionBundlePath: FIXTURE_PATH,
      realRoot: seed.paths.root, outputDir: seed.paths.verification,
    }, deps)).rejects.toThrow(/fixture/i)
    await expect(verifyRealRollout({
      expectedCommit: oid, versionBundlePath: seed.paths.bundle,
      realRoot: join(seed.paths.root, 'automated', 'A5'), outputDir: seed.paths.verification,
    }, deps)).rejects.toThrow(/A5|simulation|fixture/i)
    const evidence = await readJson(seed.paths.canary.evidence)
    await chmod(seed.paths.canary.evidence, 0o644)
    await writeJson(seed.paths.canary.evidence, { ...evidence, sourceKind: 'simulation' })
    await expect(verifyRealRollout({
      expectedCommit: oid, versionBundlePath: seed.paths.bundle,
      realRoot: seed.paths.root, outputDir: seed.paths.verification,
    }, deps)).rejects.toThrow(/simulation/i)
  })

  it('rejects missing real-evidence guarantees instead of minting green', async () => {
    const rewrite = async (path, mutate) => {
      const value = await readJson(path)
      await chmod(path, 0o644)
      await writeJson(path, mutate(value))
    }
    const verify = (seed) => verifyRealRollout({
      expectedCommit: oid, versionBundlePath: seed.paths.bundle,
      realRoot: seed.paths.root, outputDir: seed.paths.verification,
    }, deps)
    const cases = [
      {
        name: 'zero-mutations',
        error: /mutation|reread/i,
        tamper: (seed) => rewrite(seed.paths.canary.evidence, (doc) => ({
          ...doc, rereadConfirmedMutationCount: 0,
        })),
      },
      {
        name: 'legacy-overlap',
        error: /legacy/i,
        tamper: (seed) => rewrite(seed.paths.canary.evidence, (doc) => ({
          ...doc, legacyNotifierOverlapCount: 3,
        })),
      },
      {
        name: 'missing-receipt',
        error: /delivery|receipt|not found/i,
        tamper: (seed) => unlink(seed.paths.canary.teamsHourly),
      },
      {
        name: 'malformed-receipt',
        error: /delivery|malformed|receipt/i,
        tamper: (seed) => writeJson(seed.paths.canary.teamsDaily, { deliveryReceipt: false }),
      },
      {
        name: 'rollback-not-preserved',
        error: /preserved|rollback/i,
        tamper: (seed) => rewrite(seed.paths.rollback.receipt, (doc) => ({
          ...doc, journalsPreserved: false,
        })),
      },
      {
        name: 'nonzero-cutover',
        error: /cutover|closure|unsafe/i,
        tamper: (seed) => rewrite(seed.paths.cutover, (doc) => ({
          ...doc,
          cutoverBlockerClosure: {
            unsafeMutationCount: 4, replayMismatchCount: 0, legacyNotifierOverlapCount: 0,
          },
        })),
      },
      {
        name: 'missing-prior-binds',
        error: /prior|hash|bind/i,
        tamper: (seed) => rewrite(seed.paths.canary.approval, (doc) => ({
          ...doc, priorApprovalSha256s: [], priorEvidenceSha256s: [],
        })),
      },
    ]
    for (const item of cases) {
      const seed = await completeRollout(item.name)
      await item.tamper(seed)
      await expect(verify(seed), item.name).rejects.toThrow(item.error)
    }
  })
})

describe('renderRolloutDossier', () => {
  it('labels A5 as regression-only and includes the required headings', async () => {
    const seed = await completeRollout('dossier')
    await verifyRealRollout({
      expectedCommit: oid, versionBundlePath: seed.paths.bundle,
      realRoot: seed.paths.root, outputDir: seed.paths.verification,
    }, deps)
    const outputDir = join(seed.paths.root, 'eyeball', 'E1')
    const rendered = await renderRolloutDossier({
      operationsPath: join(seed.paths.root, 'missing-operations.json'),
      deliveryPath: join(seed.paths.root, 'missing-delivery.json'),
      completenessPath: join(seed.paths.root, 'missing-completeness.json'),
      retentionPath: join(seed.paths.root, 'missing-retention.json'),
      simulationPath: FIXTURE_PATH,
      shadowScopePath: seed.paths.shadow.scope,
      shadowWindowPath: seed.paths.shadow.window,
      shadowEvidencePath: seed.paths.shadow.evidence,
      shadowApprovalPath: seed.paths.shadow.approval,
      canaryScopePath: seed.paths.canary.scope,
      canaryWindowPath: seed.paths.canary.window,
      canaryEvidencePath: seed.paths.canary.evidence,
      canaryApprovalPath: seed.paths.canary.approval,
      rollbackReceiptPath: seed.paths.rollback.receipt,
      rollbackApprovalPath: seed.paths.rollback.approval,
      cutoverApprovalPath: seed.paths.cutover,
      verificationPath: join(seed.paths.verification, 'result.json'),
      outputDir,
      commit: oid,
      tree,
    }, deps)
    const markdown = await readFile(rendered.path, 'utf8')
    expect(markdown).toContain('# Real Rollout Dossier')
    expect(markdown).toContain('## Shadow')
    expect(markdown).toContain('## Canary')
    expect(markdown).toContain('## Rollback rehearsal')
    expect(markdown).toContain('## Cutover')
    expect(markdown).toContain(`candidateCommit: ${oid}`)
    expect(markdown).toContain(`candidateTree: ${tree}`)
    expect(markdown).toMatch(/status:\s*green/)
    expect(markdown).toMatch(/regression-only/i)
    const payloads = await renderCanaryPayloads({
      commit: oid, tree, outputPath: seed.paths.canary.payloads, overwrite: true,
    })
    const payloadMarkdown = await readFile(payloads.path, 'utf8')
    expect(payloadMarkdown).toContain('# Canary Delivery Payloads')
    expect(payloadMarkdown).toContain('## Teams hourly')
    expect(payloadMarkdown).toContain('## Teams daily')
    expect(payloadMarkdown).toContain('## Feishu daily')
  })
})
