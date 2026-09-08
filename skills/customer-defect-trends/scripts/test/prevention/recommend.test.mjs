import { describe, expect, it } from 'vitest'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { recommendDecision } from '../../lib/prevention/recommend.mjs'
import { MANAGER_DECISIONS } from '../../lib/prevention/schema.mjs'
import { listQueue } from '../../lib/prevention/trial.mjs'
import { withdrawClaim } from '../../lib/prevention/withdraw.mjs'
import { approvalInput, freeze, trendsProposal } from './fixtures/proposal.mjs'

const snapshot = (value) => JSON.stringify(value)
const BUDGET = freeze({
  scope: { artifacts: ['lib-a'] },
  effort: 3,
  timeBudget: 10,
  checkpoint: '2026-10-15T00:00:00.000Z',
})
const COSTS = freeze({
  executionTime: 4,
  falseAlarms: 1,
  maintenance: 2,
  reviewDelay: 3,
})
const codesOf = (recommendation) => recommendation.unmetConditions.map((row) => row.code)
const approvedFrom = (overrides = {}) => {
  const { access, trialStatus, budget, verification, adoption, ...proposalOverrides } = overrides
  const proposal = trendsProposal(proposalOverrides)
  return freeze({
    ...approveAction({ proposal, approval: approvalInput(proposal) }).action,
    ...(access !== undefined ? { access } : {}),
    ...(trialStatus !== undefined ? { trialStatus } : {}),
    ...(budget !== undefined ? { budget } : {}),
    ...(verification !== undefined ? { verification } : {}),
    ...(adoption !== undefined ? { adoption } : {}),
  })
}

describe('recommendDecision', () => {
  it('QNT-14/15 evidence-repair unverified prioritizes evidence repair; self-review is not a manager decision; automaticReleaseClearance is false', () => {
    const action = freeze({
      actionId: 'repair-1',
      actionType: 'evidence-repair',
      state: 'approved',
      reviewKind: 'self-review',
      independentAudit: { satisfied: false, reason: 'self-review-not-independent-audit' },
      verification: { status: 'unverified', kind: 'evidence-repair' },
    })
    const before = snapshot(action)
    const recommendation = recommendDecision({ action })
    expect(recommendation.decision).toBe('prioritize-evidence-repair')
    expect(MANAGER_DECISIONS).toContain(recommendation.decision)
    expect(MANAGER_DECISIONS).not.toContain('self-review')
    expect(MANAGER_DECISIONS).not.toContain('independent-audit')
    expect(recommendation.decision).not.toBe('self-review')
    expect(recommendation.decision).not.toBe('independent-audit')
    expect(codesOf(recommendation)).toEqual([
      'evidence-repair-incomplete',
      'verification-not-verified',
    ])
    expect(recommendation.automaticReleaseClearance).toBe(false)
    expect(snapshot(recommendation)).not.toMatch(/"effective"|"prevented"/)
    expect(snapshot(action)).toBe(before)
  })

  it('QNT-15 one-active-trial waits; missing budget funds a scoped trial; withdrawn contradictory-replay retires without dropping history', () => {
    const active = approvedFrom({
      proposalId: 'prev-active',
      digest: 'digest-active',
      evidenceDigest: 'evidence-active',
      trialStatus: 'active',
      budget: BUDGET,
    })
    const waiting = approvedFrom({
      proposalId: 'prev-waiting',
      digest: 'digest-waiting',
      evidenceDigest: 'evidence-waiting',
    })
    const funded = approvedFrom({
      proposalId: 'prev-funded',
      digest: 'digest-funded',
      evidenceDigest: 'evidence-funded',
      budget: BUDGET,
    })
    const withdrawn = withdrawClaim({
      action: approvedFrom({
        proposalId: 'prev-withdrawn',
        digest: 'digest-withdrawn',
        evidenceDigest: 'evidence-withdrawn',
      }),
      reason: 'contradictory-replay',
      evidence: freeze({ note: 'replay failed' }),
    }).action
    const historyBefore = snapshot(withdrawn.history)
    const queue = listQueue({ actions: freeze([active, waiting]) })
    const blocked = recommendDecision({ action: waiting, queue })
    expect(blocked.decision).toBe('wait-for-evidence')
    expect(codesOf(blocked)).toEqual(['one-active-trial'])
    const missingBudget = recommendDecision({
      action: waiting,
      queue: { active: null, backlog: [waiting] },
    })
    expect(missingBudget.decision).toBe('fund-scoped-trial')
    expect(codesOf(missingBudget)).toEqual(['budget-checkpoint-required'])
    const retired = recommendDecision({ action: withdrawn })
    expect(retired.decision).toBe('retire-control')
    expect(retired.unmetConditions).toEqual([])
    expect(withdrawn.history).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'withdrawal', reason: 'contradictory-replay' }),
    ]))
    expect(snapshot(withdrawn.history)).toBe(historyBefore)
    expect(recommendDecision({
      action: funded,
      queue: { active: null, backlog: [funded] },
    }).unmetConditions).toEqual([])
  })

  it('QNT-15 implemented without verified+exposure sets completionIsNotBenefit and does not label effective', () => {
    const action = freeze({
      ...approvedFrom({ proposalId: 'prev-complete', digest: 'digest-complete', evidenceDigest: 'evidence-complete' }),
      state: 'implemented',
      implemented: true,
      trialStatus: 'active',
      verification: { status: 'unverified', kind: 'detection-replay' },
    })
    const recommendation = recommendDecision({ action })
    expect(recommendation.completionIsNotBenefit).toBe(true)
    expect(recommendation.effectiveness.label).not.toBe('effective')
    expect(recommendation.effectiveness.label).not.toBe('prevented')
    expect(snapshot(recommendation)).not.toMatch(/"effective"|"prevented"/)
  })

  it('QNT-16 insufficient-exposure and immature-observation wait; incomparable exposure uses that unmet code; costs round-trip; no causal savings key', () => {
    const action = approvedFrom({
      proposalId: 'prev-exposure',
      digest: 'digest-exposure',
      evidenceDigest: 'evidence-exposure',
      trialStatus: 'active',
      budget: BUDGET,
      verification: { status: 'verified', kind: 'detection-replay' },
      adoption: {
        status: 'computed',
        numerator: { count: 4 },
        denominator: { count: 4 },
      },
    })
    const before = snapshot({ action, costs: COSTS })
    const insufficient = recommendDecision({
      action,
      costs: COSTS,
      recurrence: { reason: 'insufficient-exposure', status: 'inconclusive' },
    })
    expect(insufficient.decision).toBe('wait-for-evidence')
    expect(codesOf(insufficient)).toEqual(['insufficient-exposure'])
    const immature = recommendDecision({
      action,
      costs: COSTS,
      recurrence: { reason: 'immature-observation', status: 'inconclusive' },
    })
    expect(immature.decision).toBe('wait-for-evidence')
    expect(codesOf(immature)).toEqual(['immature-observation'])
    const incomparable = recommendDecision({
      action,
      costs: COSTS,
      comparison: { reason: 'incomparable-exposure-or-composition', status: 'not-evaluable' },
    })
    expect(incomparable.decision).toBe('wait-for-evidence')
    expect(codesOf(incomparable)).toEqual(['incomparable-exposure-or-composition'])
    expect(insufficient.costs).toEqual(COSTS)
    expect(insufficient).not.toHaveProperty('causalSavings')
    expect(snapshot({ action, costs: COSTS })).toBe(before)
  })

  it('unproven explicit hypothesis prioritizes investigation', () => {
    const action = freeze({
      actionId: 'hyp-1',
      actionType: 'detection',
      state: 'proposed',
      hypothesis: { explicit: true, proven: false, proofStatus: 'absent' },
    })
    const recommendation = recommendDecision({ action })
    expect(recommendation.decision).toBe('prioritize-investigation')
    expect(codesOf(recommendation)).toEqual(['mechanism-unproven'])
  })

  it('approved plus valid budget and no active trial funds a scoped trial with empty unmetConditions', () => {
    const action = approvedFrom({ budget: BUDGET })
    const recommendation = recommendDecision({
      action,
      queue: { active: null, backlog: [action] },
    })
    expect(recommendation.decision).toBe('fund-scoped-trial')
    expect(recommendation.unmetConditions).toEqual([])
    expect(recommendation.automaticReleaseClearance).toBe(false)
  })

  it('verified plus partial adoption expands adoption', () => {
    const action = approvedFrom({
      trialStatus: 'active',
      budget: BUDGET,
      verification: { status: 'verified', kind: 'detection-replay' },
      adoption: {
        status: 'computed',
        numerator: { count: 1 },
        denominator: { count: 5 },
      },
    })
    const recommendation = recommendDecision({ action, queue: listQueue({ actions: [action] }) })
    expect(recommendation.decision).toBe('expand-adoption')
    expect(codesOf(recommendation)).toContain('adoption-incomplete')
  })

  it('does not mutate input', () => {
    const action = approvedFrom({ budget: BUDGET })
    const input = { action, queue: { active: null, backlog: [action] }, costs: COSTS }
    const before = snapshot(input)
    recommendDecision(input)
    expect(snapshot(input)).toBe(before)
  })
})
