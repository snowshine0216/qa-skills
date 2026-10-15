import { loadStart, head, plan, contract, options, codes, realContract, revisionThreeAllowedChanges, stageTwoOptions } from './start-stage.fixtures.mjs'
import { readRecoveredAuthorityBytes } from './fixtures/recoveredAuthority.mjs'

import { describe, expect, test } from 'vitest'

describe('startStage', () => {

  test('does not call a dispatcher or any branch mutation', async () => {
    const calls = []
    const result = await (await loadStart()).startStage(options({
      readRepositoryState: async () => { calls.push('read-state'); return { headBranch: 'codex/cdt-recovery-s0', headSha: head, pr: null } },
      dispatch: () => calls.push('dispatch'),
      switchBranch: () => calls.push('switch'),
    }))
    expect(result.allowed).toBe(true)
    expect(calls).toEqual(['read-state'])
  })

  test('real Stage 0 dispatch admits the three revision-3 authorized plan edits', async () => {
    const authorizedPlanEdits = [
      'docs/plans/2026-09-12-customer-defect-trends-recovery.md',
      'docs/plans/customer-defect-trends-recovery/stage-delivery-implementation.md',
      'docs/plans/customer-defect-trends-recovery/workflow-hardening.md',
    ]
    const authorizedPaths = new Set(revisionThreeAllowedChanges().map(row => row.path))
    expect(authorizedPlanEdits.every(path => authorizedPaths.has(path))).toBe(true)
    const value = realContract()
    const result = await (await loadStart()).startStage(options({
      contract: value,
      ownedPaths: authorizedPlanEdits,
      readRepositoryBytes: async path => readRecoveredAuthorityBytes(path),
    }))
    expect(result.issues).toEqual([])
    expect(result.packet).toMatchObject({ ownedPaths: authorizedPlanEdits })
  })

  test.each([
    ['pending', value => Object.assign(value.decisionGates[0], { status: 'pending-user-decision', userDecisionRef: null })],
    ['rejected', value => Object.assign(value.decisionGates[0], { status: 'rejected', userDecisionRef: 'user-message:nav-rejected' })],
    ['missing', value => { value.decisionGates = [] }],
    ['conflict', value => { value.decisionGates.push({ ...value.decisionGates[0] }) }],
  ])('blocks real Stage 2 %s navigation decision before repository reads', async (_label, mutate) => {
    const calls = []; const input = stageTwoOptions(mutate)
    input.readRepositoryState = async () => { calls.push('read-state'); return null }
    const result = await (await loadStart()).startStage(input)
    expect(result).toMatchObject({ allowed: false, packet: null })
    expect(codes(result)).toContain('PENDING_DECISION_GATE')
    expect(calls).toEqual([])
  })
})

describe('startStage', () => {

  test('allows real Stage 2 only after a distinct separately approved decision', async () => {
    const input = stageTwoOptions(value => Object.assign(value.decisionGates[0], { status: 'approved', userDecisionRef: 'user-message:nav-approved' }))
    const result = await (await loadStart()).startStage(input)
    expect(result.allowed).toBe(true); expect(result.packet).toMatchObject({ stageId: '2', requirementIds: ['R06', 'R07', 'R08', 'R09', 'R14', 'R15'] })
  })
})
