import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sha256 } from '../../lib/sha256.mjs'
import {
  captureRolloutPhase, reviewRolloutPhase,
} from '../../lib/rollout/index.mjs'
import { FIXTURE_PATH, oid, readJson, seedRealInputs, tempDir, tree, writeJson } from './fixtures.mjs'

const capture = (seed, phase, extra = {}) => captureRolloutPhase({
  phase,
  mode: phase === 'shadow' ? 'observe-only' : 'mutation-and-delivery',
  exactCommit: oid,
  versionBundlePath: seed.paths.bundle,
  scopePath: seed.paths[phase].scope,
  windowPath: seed.paths[phase].window,
  outputPath: seed.paths[phase].evidence,
  ...extra,
}, { currentCommit: () => oid, currentTree: () => tree })

describe('captureRolloutPhase', () => {
  it('writes real shadow evidence bound to immutable scope and window hashes', async () => {
    const seed = await seedRealInputs(await tempDir('shadow'))
    const beforeScope = await readFile(seed.paths.shadow.scope, 'utf8')
    const beforeWindow = await readFile(seed.paths.shadow.window, 'utf8')
    const result = await capture(seed, 'shadow')
    const evidence = await readJson(seed.paths.shadow.evidence)
    expect(result.path).toBe(seed.paths.shadow.evidence)
    expect(evidence).toMatchObject({
      schemaVersion: 'customer-defect-triage/real-rollout-evidence/v1',
      phase: 'shadow',
      sourceKind: 'real_scheduled_rollout',
      candidateCommit: oid,
      candidateTree: tree,
      versionBundleSha256: seed.bundleSha,
      scopeSha256: seed.shadowScopeFile.sha256,
      windowSha256: seed.shadowWindow.sha256,
      priorApprovalSha256s: [],
    })
    expect(evidence.scheduledRuns).toEqual((await readJson(seed.paths.shadow.scope)).scheduledRuns)
    expect(await readFile(seed.paths.shadow.scope, 'utf8')).toBe(beforeScope)
    expect(await readFile(seed.paths.shadow.window, 'utf8')).toBe(beforeWindow)
  })

  it('requires prior shadow approval and a narrowed later canary', async () => {
    const seed = await seedRealInputs(await tempDir('canary'))
    await expect(capture(seed, 'canary')).rejects.toThrow(/prior approval/i)
    await capture(seed, 'shadow')
    await reviewRolloutPhase({
      phase: 'shadow',
      evidencePath: seed.paths.shadow.evidence,
      approvedBy: 'xuyin',
      outputPath: seed.paths.shadow.approval,
    }, { currentCommit: () => oid, currentTree: () => tree })
    const result = await capture(seed, 'canary', { priorApprovalPath: seed.paths.shadow.approval })
    const evidence = await readJson(result.path)
    const approval = await readJson(seed.paths.shadow.approval)
    expect(evidence.phase).toBe('canary')
    expect(evidence.mode ?? 'mutation-and-delivery').toBe('mutation-and-delivery')
    expect(evidence.rereadConfirmedMutationCount).toBeGreaterThan(0)
    expect(evidence.legacyNotifierOverlapCount).toBe(0)
    expect(evidence.deliveryArtifactSha256s).toEqual(seed.deliveryShas)
    expect(evidence.priorApprovalSha256s).toEqual([
      sha256(await readFile(seed.paths.shadow.approval, 'utf8')),
    ])
    expect(approval.approvalScope).toBe('real-rollout-shadow')
  })

  it('rejects fixture paths, simulation provenance, and automated/A5 artifacts', async () => {
    const seed = await seedRealInputs(await tempDir('reject'))
    await expect(captureRolloutPhase({
      phase: 'shadow', mode: 'observe-only', exactCommit: oid,
      versionBundlePath: seed.paths.bundle, scopePath: FIXTURE_PATH,
      windowPath: seed.paths.shadow.window, outputPath: seed.paths.shadow.evidence,
    }, { currentCommit: () => oid, currentTree: () => tree })).rejects.toThrow(/fixture/i)

    const a5Scope = join(seed.paths.root, 'automated', 'A5', 'scope.json')
    await expect(captureRolloutPhase({
      phase: 'shadow', mode: 'observe-only', exactCommit: oid,
      versionBundlePath: seed.paths.bundle, scopePath: a5Scope,
      windowPath: seed.paths.shadow.window, outputPath: seed.paths.shadow.evidence,
    }, { currentCommit: () => oid, currentTree: () => tree })).rejects.toThrow(/A5|simulation|fixture/i)

    const scope = await readJson(seed.paths.shadow.scope)
    await writeJson(seed.paths.shadow.scope, { ...scope, sourceKind: 'simulation' })
    await expect(capture(seed, 'shadow')).rejects.toThrow(/simulation/i)
  })

  it('rejects commit drift and a widened or overlapping canary', async () => {
    const overlap = await seedRealInputs(await tempDir('overlap'), { canaryStartAt: '2026-08-10T00:30:00Z' })
    await capture(overlap, 'shadow')
    await reviewRolloutPhase({
      phase: 'shadow', evidencePath: overlap.paths.shadow.evidence, approvedBy: 'xuyin',
      outputPath: overlap.paths.shadow.approval,
    }, { currentCommit: () => oid, currentTree: () => tree })
    await expect(capture(overlap, 'canary', { priorApprovalPath: overlap.paths.shadow.approval }))
      .rejects.toThrow(/window|overlap/i)

    const wide = await seedRealInputs(await tempDir('wide'), { canaryCohorts: ['cohort-a', 'cohort-b', 'cohort-c'] })
    await capture(wide, 'shadow')
    await reviewRolloutPhase({
      phase: 'shadow', evidencePath: wide.paths.shadow.evidence, approvedBy: 'xuyin',
      outputPath: wide.paths.shadow.approval,
    }, { currentCommit: () => oid, currentTree: () => tree })
    await expect(capture(wide, 'canary', { priorApprovalPath: wide.paths.shadow.approval }))
      .rejects.toThrow(/narrow|widen|cohort/i)

    const drift = await seedRealInputs(await tempDir('drift'))
    await expect(captureRolloutPhase({
      phase: 'shadow', mode: 'observe-only', exactCommit: 'a'.repeat(40),
      versionBundlePath: drift.paths.bundle, scopePath: drift.paths.shadow.scope,
      windowPath: drift.paths.shadow.window, outputPath: drift.paths.shadow.evidence,
    }, { currentCommit: () => oid, currentTree: () => tree })).rejects.toThrow(/commit/i)
  })

  it('does not invent canary success counts from malformed delivery receipts', async () => {
    const seed = await seedRealInputs(await tempDir('no-observe'))
    await capture(seed, 'shadow')
    await reviewRolloutPhase({
      phase: 'shadow', evidencePath: seed.paths.shadow.evidence, approvedBy: 'xuyin',
      outputPath: seed.paths.shadow.approval,
    }, { currentCommit: () => oid, currentTree: () => tree })
    await writeJson(seed.paths.canary.teamsHourly, { deliveryReceipt: false })
    await expect(capture(seed, 'canary', { priorApprovalPath: seed.paths.shadow.approval }))
      .rejects.toThrow(/delivery|malformed|receipt/i)
  })
})
