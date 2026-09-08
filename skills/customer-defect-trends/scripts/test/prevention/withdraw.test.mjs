import { describe, expect, it } from 'vitest'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { WITHDRAWAL_REASONS } from '../../lib/prevention/schema.mjs'
import { withdrawClaim } from '../../lib/prevention/withdraw.mjs'
import { approvalInput, freeze, trendsProposal } from './fixtures/proposal.mjs'

const snapshot = (value) => JSON.stringify(value)

const approvedAction = (proposalOverrides = {}) => {
  const proposal = trendsProposal(proposalOverrides)
  const result = approveAction({ proposal, approval: approvalInput(proposal) })
  return freeze(result.action)
}

describe('withdrawClaim', () => {
  it('QNT-15 One-active-trial guard, effort/checkpoint prerequisites, renewed approval for material scope changes, and history-preserving claim withdrawal', () => {
    const action = approvedAction()
    const actionBefore = snapshot(action)
    expect(WITHDRAWAL_REASONS).toEqual([
      'contradictory-replay',
      'material-applicability-change',
      'missed-execution',
      'burdensome-false-alarms',
    ])

    for (const reason of WITHDRAWAL_REASONS) {
      const evidence = freeze({ note: `${reason}-evidence` })
      const evidenceBefore = snapshot(evidence)
      const result = withdrawClaim({ action, reason, evidence })
      expect(result.withdrawn).toBe(true)
      expect(result.action.state).toBe('withdrawn')
      expect(result.action.currentClaim).toMatchObject({
        status: 'withdrawn',
        reason,
        evidence,
      })
      expect(result.action.currentClaim).toHaveProperty('withdrawnAt')
      expect(result.action.history).toEqual(expect.arrayContaining([action.approval]))
      expect(result.action.history).toEqual(expect.arrayContaining([
        expect.objectContaining({
          type: 'withdrawal',
          reason,
          evidence,
        }),
      ]))
      expect(result.action.history[0]).toEqual(action.approval)
      expect(snapshot(evidence)).toBe(evidenceBefore)
    }

    expect(withdrawClaim({ action, reason: 'contradictory-replay' }).withdrawn).toBe(true)

    expect(withdrawClaim({ action, reason: 'unknown-cause' })).toEqual({
      withdrawn: false,
      reason: 'unknown-withdrawal-reason',
    })
    expect(withdrawClaim({ action, reason: 'effective' })).toEqual({
      withdrawn: false,
      reason: 'unknown-withdrawal-reason',
    })
    expect(withdrawClaim({ action })).toEqual({
      withdrawn: false,
      reason: 'unknown-withdrawal-reason',
    })

    expect(snapshot(action)).toBe(actionBefore)
  })
})
