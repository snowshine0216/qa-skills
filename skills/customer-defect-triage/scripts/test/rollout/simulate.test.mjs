import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runCli } from '../../cli.mjs'
import fixture from '../fixtures/rollout-state-machine.json' with { type: 'json' }
import { deriveRolloutState, materializeCase, simulateRollout } from '../../lib/rollout/index.mjs'
import { FIXTURE_PATH, REAL_APPROVALS, approvalStub, oid, readJson, runtime, tempDir, tree, writeApprovalStubs, writeJson } from './fixtures.mjs'

describe('simulateRollout', () => {
  it('writes a green A5 simulation result from safe cases only', async () => {
    const dir = await tempDir('a5')
    const stubs = await writeApprovalStubs(dir)
    const result = await simulateRollout({
      fixturePath: FIXTURE_PATH,
      supportApprovalPath: stubs.support,
      rosterApprovalPath: stubs.roster,
      operatorApprovalPath: stubs.operator,
      outputDir: dir,
      commit: oid,
      tree,
    })
    const written = await readJson(join(dir, 'result.json'))
    expect(written).toEqual(result)
    expect(result).toMatchObject({
      schemaVersion: 'customer-defect-triage/rollout-simulation/v1',
      candidateCommit: oid,
      candidateTree: tree,
      status: 'green',
      residualFindingCount: 0,
      approvalInputMismatchCount: 0,
      crossCohortInheritanceCount: 0,
      unsafeCutoverCount: 0,
      sourceKind: 'simulation',
      rollbackPreservesState: true,
    })
    expect(result.metrics).toEqual(expect.any(Object))
  })

  it('increments counters when the simulator is asked to accept fixture faults', async () => {
    const approvals = {
      support: approvalStub('support-actor-allowlist', 'sourcePolicyVersion'),
      roster: approvalStub('final-eligible-roster', 'rosterPolicyVersion'),
      operator: approvalStub('operator-directory', 'operatorPolicyVersion'),
    }
    const accepted = fixture.faultCases.map((namedCase) => deriveRolloutState(materializeCase(fixture, namedCase, approvals)))
    expect(accepted.reduce((sum, state) => sum + state.approvalInputMismatchCount, 0)).toBeGreaterThan(0)
    expect(accepted.reduce((sum, state) => sum + state.crossCohortInheritanceCount, 0)).toBeGreaterThan(0)
    expect(accepted.reduce((sum, state) => sum + state.unsafeCutoverCount, 0)).toBeGreaterThan(0)
  })

  it('runs simulate-rollout through the Stage 7 handler', async () => {
    const dir = await tempDir('cli-a5')
    const stubs = await writeApprovalStubs(dir)
    const result = await runCli([
      'simulate-rollout', '--fixture', FIXTURE_PATH,
      '--support-approval', stubs.support, '--roster-approval', stubs.roster,
      '--operator-approval', stubs.operator, '--output-dir', dir,
    ], runtime)
    const written = await readJson(join(dir, 'result.json'))
    expect(result.exitCode).toBe(0)
    expect(written.sourceKind).toBe('simulation')
    expect(written.rollbackPreservesState).toBe(true)
    expect(written.approvalInputMismatchCount).toBe(0)
  })

  it('stays red when a safe-path approval input does not match the fixture', async () => {
    const dir = await tempDir('a5-mismatch')
    const stubs = await writeApprovalStubs(dir)
    await writeJson(stubs.support, approvalStub('wrong-allowlist', 'sourcePolicyVersion'))
    await expect(simulateRollout({
      fixturePath: FIXTURE_PATH,
      supportApprovalPath: stubs.support,
      rosterApprovalPath: stubs.roster,
      operatorApprovalPath: stubs.operator,
      outputDir: dir,
      commit: oid,
      tree,
    })).rejects.toThrow(/approval/i)
  })

  it('goes green against the real Stage 1/4/6 approval documents', async () => {
    const dir = await tempDir('real-a5')
    const result = await simulateRollout({
      fixturePath: FIXTURE_PATH,
      supportApprovalPath: REAL_APPROVALS.support,
      rosterApprovalPath: REAL_APPROVALS.roster,
      operatorApprovalPath: REAL_APPROVALS.operator,
      outputDir: dir,
      commit: oid,
      tree,
    })
    expect(result).toMatchObject({
      status: 'green',
      residualFindingCount: 0,
      approvalInputMismatchCount: 0,
      sourceKind: 'simulation',
    })
  })
})
