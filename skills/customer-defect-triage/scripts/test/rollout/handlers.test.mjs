import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runCli } from '../../cli.mjs'
import { FIXTURE_PATH, oid, readJson, runtime, seedRealInputs, tempDir, writeApprovalStubs } from './fixtures.mjs'

describe('stage 7 rollout handlers', () => {
  it('captures, reviews, rehearses, verifies, and renders through the CLI', async () => {
    const seed = await seedRealInputs(await tempDir('cli'))
    const shadowCapture = await runCli([
      'capture-real-rollout-phase', '--phase', 'shadow', '--mode', 'observe-only',
      '--exact-commit', oid, '--version-bundle', seed.paths.bundle,
      '--scope', seed.paths.shadow.scope, '--window', seed.paths.shadow.window,
      '--output', seed.paths.shadow.evidence,
    ], runtime)
    const shadowReview = await runCli([
      'review-real-rollout-phase', '--phase', 'shadow', '--evidence', seed.paths.shadow.evidence,
      '--approved-by', 'xuyin', '--output', seed.paths.shadow.approval,
    ], runtime)
    const canaryCapture = await runCli([
      'capture-real-rollout-phase', '--phase', 'canary', '--mode', 'mutation-and-delivery',
      '--exact-commit', oid, '--version-bundle', seed.paths.bundle,
      '--scope', seed.paths.canary.scope, '--window', seed.paths.canary.window,
      '--requires-prior-approval', seed.paths.shadow.approval, '--output', seed.paths.canary.evidence,
    ], runtime)
    const canaryReview = await runCli([
      'review-real-rollout-phase', '--phase', 'canary', '--evidence', seed.paths.canary.evidence,
      '--approved-by', 'xuyin', '--output', seed.paths.canary.approval,
    ], runtime)
    const rollback = await runCli([
      'rehearse-real-rollback', '--exact-commit', oid, '--version-bundle', seed.paths.bundle,
      '--canary-evidence', seed.paths.canary.evidence, '--output', seed.paths.rollback.receipt,
    ], runtime)
    const rollbackReview = await runCli([
      'review-real-rollback', '--receipt', seed.paths.rollback.receipt,
      '--approved-by', 'xuyin', '--output', seed.paths.rollback.approval,
    ], runtime)
    const cutover = await runCli([
      'approve-real-cutover', '--exact-commit', oid, '--version-bundle', seed.paths.bundle,
      '--shadow-evidence', seed.paths.shadow.evidence, '--shadow-approval', seed.paths.shadow.approval,
      '--canary-evidence', seed.paths.canary.evidence, '--canary-approval', seed.paths.canary.approval,
      '--rollback-receipt', seed.paths.rollback.receipt, '--rollback-approval', seed.paths.rollback.approval,
      '--approved-by', 'xuyin', '--output', seed.paths.cutover,
    ], runtime)
    const verified = await runCli([
      'verify-real-rollout', '--expected-commit', oid, '--version-bundle', seed.paths.bundle,
      '--real-root', seed.paths.root, '--output-dir', seed.paths.verification,
    ], runtime)
    const dossierDir = join(seed.paths.root, 'eyeball', 'E1')
    const dossier = await runCli([
      'render-rollout-dossier',
      '--operations', seed.paths.jenkinsManifest,
      '--delivery', seed.paths.jenkinsReceipt,
      '--completeness', seed.paths.policy,
      '--retention', seed.paths.policy,
      '--simulation-regression', FIXTURE_PATH,
      '--shadow-scope', seed.paths.shadow.scope,
      '--shadow-window', seed.paths.shadow.window,
      '--real-shadow', seed.paths.shadow.evidence,
      '--shadow-approval', seed.paths.shadow.approval,
      '--canary-scope', seed.paths.canary.scope,
      '--canary-window', seed.paths.canary.window,
      '--real-canary', seed.paths.canary.evidence,
      '--canary-approval', seed.paths.canary.approval,
      '--rollback-receipt', seed.paths.rollback.receipt,
      '--rollback-approval', seed.paths.rollback.approval,
      '--cutover-approval', seed.paths.cutover,
      '--real-verification', join(seed.paths.verification, 'result.json'),
      '--output-dir', dossierDir,
    ], runtime)
    expect([
      shadowCapture, shadowReview, canaryCapture, canaryReview, rollback, rollbackReview, cutover, verified, dossier,
    ].every((result) => result.exitCode === 0)).toBe(true)
    expect((await readJson(join(seed.paths.verification, 'result.json'))).status).toBe('green')
    expect((await readJson(seed.paths.cutover)).approvalScope).toBe('real-rollout-cutover')
  })

  it('rejects real CLI commands pointed at the simulation fixture', async () => {
    const denied = await runCli([
      'capture-real-rollout-phase', '--phase', 'shadow', '--mode', 'observe-only',
      '--exact-commit', oid, '--version-bundle', FIXTURE_PATH,
      '--scope', FIXTURE_PATH, '--window', FIXTURE_PATH, '--output', FIXTURE_PATH,
    ], runtime)
    expect(denied.exitCode).toBe(3)
    expect(denied.stderr).toMatch(/fixture|simulation/i)
  })

  it('requires simulate-rollout fixture and approval flags', async () => {
    const missing = await runCli(['simulate-rollout'], runtime)
    const dir = await tempDir('flags')
    const stubs = await writeApprovalStubs(dir)
    const ok = await runCli([
      'simulate-rollout', '--fixture', FIXTURE_PATH,
      '--support-approval', stubs.support, '--roster-approval', stubs.roster,
      '--operator-approval', stubs.operator, '--output-dir', dir,
    ], runtime)
    expect(missing.exitCode).toBe(1)
    expect(missing.stderr).toMatch(/--fixture/)
    expect(ok.exitCode).toBe(0)
  })
})
