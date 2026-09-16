import { describe, expect, it } from 'vitest'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { PREVENTIVE_ACTION_TYPES } from '../../lib/prevention/schema.mjs'
import { reviseAction } from '../../lib/prevention/revise.mjs'
import { chainTrial, listQueue, startTrial } from '../../lib/prevention/trial.mjs'
import { withdrawClaim } from '../../lib/prevention/withdraw.mjs'
import { approvalInput, freeze, trendsProposal } from './fixtures/proposal.mjs'

const snapshot = (value) => JSON.stringify(value)

const BUDGET = freeze({
  scope: { artifacts: ['lib-a'] },
  effort: 3,
  timeBudget: 10,
  checkpoint: '2026-10-15T00:00:00.000Z',
})

const approvedAction = ({ access = { available: true }, trialStatus, ...proposalOverrides } = {}) => {
  const proposal = trendsProposal(proposalOverrides)
  const result = approveAction({ proposal, approval: approvalInput(proposal) })
  return freeze({
    ...result.action,
    access,
    ...(trialStatus !== undefined ? { trialStatus } : {}),
  })
}

describe('trial lifecycle', () => {
  it('approved candidate without declared execution authority cannot start a trial', () => {
    const approved = approvedAction()
    const { access: _access, ...withoutAccess } = approved
    const candidate = freeze(withoutAccess)
    const before = snapshot(candidate)

    expect(startTrial({
      actions: freeze([candidate]),
      candidate,
      budget: BUDGET,
    })).toEqual({
      started: false,
      reason: 'authority-unavailable',
      recommendation: true,
      queue: { active: null, backlog: [candidate] },
    })
    expect(startTrial({
      actions: freeze([approved]),
      candidate: approved,
      budget: BUDGET,
    }).started).toBe(true)
    expect(snapshot(candidate)).toBe(before)
  })

  it('QNT-15 One-active-trial guard, effort/checkpoint prerequisites, renewed approval for material scope changes, and history-preserving claim withdrawal', () => {
    const detection = approvedAction({ proposalId: 'prev-proposal-1' })
    const second = approvedAction({
      proposalId: 'prev-proposal-2',
      digest: 'gap-miner-digest-bbb',
      evidenceDigest: 'evidence-digest-bbb',
    })
    const processControl = approvedAction({
      proposalId: 'prev-proposal-process',
      digest: 'gap-miner-digest-process',
      evidenceDigest: 'evidence-digest-process',
      actionType: 'execution-selection',
    })
    const repair = approvedAction({
      proposalId: 'prev-proposal-repair',
      digest: 'gap-miner-digest-repair',
      evidenceDigest: 'evidence-digest-repair',
      actionType: 'evidence-repair',
    })
    const unapproved = freeze({ ...trendsProposal({ proposalId: 'prev-proposal-draft' }), state: 'proposed' })
    const unauthorized = approvedAction({
      proposalId: 'prev-proposal-auth',
      digest: 'gap-miner-digest-auth',
      evidenceDigest: 'evidence-digest-auth',
      access: { available: false },
    })

    const detectionBefore = snapshot(detection)
    const secondBefore = snapshot(second)
    const repairBefore = snapshot(repair)
    const unapprovedBefore = snapshot(unapproved)
    const unauthorizedBefore = snapshot(unauthorized)
    const budgetBefore = snapshot(BUDGET)

    expect(listQueue()).toEqual({ active: null, backlog: [] })
    expect(listQueue({})).toEqual({ active: null, backlog: [] })

    const emptyQueueActions = freeze([unapproved, repair, processControl])
    const listed = listQueue({ actions: emptyQueueActions })
    expect(listed.active).toBeNull()
    expect(listed.backlog).toEqual([unapproved, repair, processControl])
    expect(PREVENTIVE_ACTION_TYPES).not.toContain('evidence-repair')

    const missingEffort = startTrial({
      actions: freeze([detection]),
      candidate: detection,
      budget: freeze({
        scope: BUDGET.scope,
        timeBudget: BUDGET.timeBudget,
        checkpoint: BUDGET.checkpoint,
      }),
    })
    expect(missingEffort).toEqual({
      started: false,
      reason: 'budget-checkpoint-required',
      queue: { active: null, backlog: [detection] },
    })

    const missingCheckpoint = startTrial({
      actions: freeze([detection]),
      candidate: detection,
      budget: freeze({
        scope: BUDGET.scope,
        effort: BUDGET.effort,
        timeBudget: BUDGET.timeBudget,
      }),
    })
    expect(missingCheckpoint.started).toBe(false)
    expect(missingCheckpoint.reason).toBe('budget-checkpoint-required')

    const zeroEffort = startTrial({
      actions: freeze([detection]),
      candidate: detection,
      budget: freeze({ ...BUDGET, effort: 0 }),
    })
    expect(zeroEffort.reason).toBe('budget-checkpoint-required')

    const badCheckpoint = startTrial({
      actions: freeze([detection]),
      candidate: detection,
      budget: freeze({ ...BUDGET, checkpoint: 'not-an-iso-timestamp' }),
    })
    expect(badCheckpoint.reason).toBe('budget-checkpoint-required')

    const unapprovedStart = startTrial({
      actions: freeze([unapproved]),
      candidate: unapproved,
      budget: BUDGET,
    })
    expect(unapprovedStart).toEqual({
      started: false,
      reason: 'approval-required',
      queue: { active: null, backlog: [unapproved] },
    })

    const repairStart = startTrial({
      actions: freeze([repair]),
      candidate: repair,
      budget: BUDGET,
    })
    expect(repairStart.started).toBe(false)
    expect(repairStart.reason).toBe('evidence-repair-not-a-trial')
    expect(repairStart.queue.active).toBeNull()
    expect(repairStart.queue.backlog).toEqual([repair])

    const unauthorizedStart = startTrial({
      actions: freeze([unauthorized]),
      candidate: unauthorized,
      budget: BUDGET,
    })
    expect(unauthorizedStart).toEqual({
      started: false,
      reason: 'authority-unavailable',
      recommendation: true,
      queue: { active: null, backlog: [unauthorized] },
    })

    const started = startTrial({
      actions: freeze([detection, second, repair]),
      candidate: detection,
      budget: BUDGET,
    })
    expect(started.started).toBe(true)
    expect(started.action).toMatchObject({
      actionId: detection.actionId,
      trialStatus: 'active',
      budget: BUDGET,
      state: 'approved',
    })
    expect(started.queue.active).toEqual(started.action)
    expect(started.queue.backlog).toEqual([second, repair])
    expect(started.queue.backlog).not.toContainEqual(expect.objectContaining({ trialStatus: 'active' }))

    const actionsWithActive = freeze([started.action, second, repair])
    const actionsBefore = snapshot(actionsWithActive)
    const secondStart = startTrial({
      actions: actionsWithActive,
      candidate: second,
      budget: BUDGET,
    })
    expect(secondStart.started).toBe(false)
    expect(secondStart.reason).toBe('one-active-trial')
    expect(secondStart.activeId).toBe(started.action.actionId)
    expect(secondStart.queue.active).toEqual(started.action)
    expect(secondStart.queue.active.trialStatus).toBe('active')
    expect(secondStart.queue.backlog).toEqual([second, repair])
    expect(secondStart.queue.backlog).toContainEqual(second)
    expect(snapshot(actionsWithActive)).toBe(actionsBefore)
    expect(snapshot(second)).toBe(secondBefore)

    const repairWhileActive = startTrial({
      actions: actionsWithActive,
      candidate: repair,
      budget: BUDGET,
    })
    expect(repairWhileActive.started).toBe(false)
    expect(repairWhileActive.reason).toBe('evidence-repair-not-a-trial')
    expect(repairWhileActive.queue.active).toEqual(started.action)

    const repairMarkedActive = freeze({ ...repair, trialStatus: 'active' })
    const mixedQueue = listQueue({
      actions: freeze([second, repairMarkedActive, started.action, processControl]),
    })
    expect(mixedQueue.active).toEqual(started.action)
    expect(mixedQueue.backlog).toEqual([second, repairMarkedActive, processControl])
    expect(mixedQueue.active.actionType).not.toBe('evidence-repair')

    expect(chainTrial({ completed: started.action, next: second })).toEqual({
      chained: false,
      reason: 'no-automatic-trial-chaining',
    })
    expect(chainTrial()).toEqual({
      chained: false,
      reason: 'no-automatic-trial-chaining',
    })

    expect(snapshot(detection)).toBe(detectionBefore)
    expect(snapshot(second)).toBe(secondBefore)
    expect(snapshot(repair)).toBe(repairBefore)
    expect(snapshot(unapproved)).toBe(unapprovedBefore)
    expect(snapshot(unauthorized)).toBe(unauthorizedBefore)
    expect(snapshot(BUDGET)).toBe(budgetBefore)
  })

  it('QNT-15 withdrawing the live preventive trial frees the one-active-trial slot for the next approved action', () => {
    const first = approvedAction({ proposalId: 'prev-proposal-withdraw-a' })
    const second = approvedAction({
      proposalId: 'prev-proposal-withdraw-b',
      digest: 'gap-miner-digest-withdraw-b',
      evidenceDigest: 'evidence-digest-withdraw-b',
    })
    const firstBefore = snapshot(first)
    const secondBefore = snapshot(second)

    const startedA = startTrial({
      actions: freeze([first, second]),
      candidate: first,
      budget: BUDGET,
    })
    expect(startedA.started).toBe(true)
    expect(startedA.queue.active.actionId).toBe(first.actionId)

    const withdrawn = withdrawClaim({
      action: startedA.action,
      reason: 'contradictory-replay',
      evidence: freeze({ note: 'withdraw-evidence' }),
    })
    expect(withdrawn.withdrawn).toBe(true)
    expect(withdrawn.action.state).toBe('withdrawn')
    expect(withdrawn.action.trialStatus).toBe('active')

    const afterWithdraw = freeze([withdrawn.action, second])
    expect(listQueue({ actions: afterWithdraw }).active).toBeNull()
    expect(listQueue({ actions: freeze([{ ...startedA.action, state: 'retired' }, second]) }).active).toBeNull()
    expect(listQueue({ actions: freeze([{ ...startedA.action, state: 'rejected' }, second]) }).active).toBeNull()

    const startedB = startTrial({
      actions: afterWithdraw,
      candidate: second,
      budget: BUDGET,
    })
    expect(startedB.started).toBe(true)
    expect(startedB.queue.active).toEqual(startedB.action)
    expect(startedB.queue.active.actionId).toBe(second.actionId)
    expect(startedB.queue.active).not.toEqual(withdrawn.action)
    expect(startedB.queue.backlog).toContainEqual(withdrawn.action)
    expect(startedB.queue.backlog).not.toContainEqual(
      expect.objectContaining({ actionId: first.actionId, trialStatus: 'active', state: 'approved' }),
    )

    expect(snapshot(first)).toBe(firstBefore)
    expect(snapshot(second)).toBe(secondBefore)
  })

  it('QNT-15 two already-active preventives keep the first as queue.active and still refuse a third trial', () => {
    const first = approvedAction({
      proposalId: 'prev-proposal-active-1',
      trialStatus: 'active',
    })
    const second = approvedAction({
      proposalId: 'prev-proposal-active-2',
      digest: 'gap-miner-digest-active-2',
      evidenceDigest: 'evidence-digest-active-2',
      trialStatus: 'active',
    })
    const third = approvedAction({
      proposalId: 'prev-proposal-active-3',
      digest: 'gap-miner-digest-active-3',
      evidenceDigest: 'evidence-digest-active-3',
    })
    const firstBefore = snapshot(first)
    const secondBefore = snapshot(second)
    const thirdBefore = snapshot(third)
    const actions = freeze([first, second, third])

    const queued = listQueue({ actions })
    expect(queued.active).toEqual(first)
    expect(queued.backlog).toEqual([second, third])

    const thirdStart = startTrial({
      actions,
      candidate: third,
      budget: BUDGET,
    })
    expect(thirdStart.started).toBe(false)
    expect(thirdStart.reason).toBe('one-active-trial')
    expect(thirdStart.activeId).toBe(first.actionId)
    expect(thirdStart.queue.active).toEqual(first)
    expect(thirdStart.queue.backlog).toEqual([second, third])

    expect(snapshot(first)).toBe(firstBefore)
    expect(snapshot(second)).toBe(secondBefore)
    expect(snapshot(third)).toBe(thirdBefore)
  })

  it('QNT-15 a revised approved candidate can startTrial when no active trial occupies the slot', () => {
    const original = approvedAction({ proposalId: 'prev-proposal-revised-start' })
    const originalBefore = snapshot(original)
    const revision = freeze({
      intendedCheck: { checkId: 'chk-2', kind: 'detection-replay' },
    })
    const revisionBefore = snapshot(revision)
    const revised = reviseAction({ action: original, revision })
    expect(revised.revised).toBe(true)
    expect(revised.action.state).toBe('revised')
    expect(revised.action.approval).toEqual(original.approval)

    const candidate = freeze(revised.action)
    const candidateBefore = snapshot(candidate)
    const started = startTrial({
      actions: freeze([candidate]),
      candidate,
      budget: BUDGET,
    })
    expect(started.started).toBe(true)
    expect(started.action).toMatchObject({
      actionId: original.actionId,
      state: 'revised',
      trialStatus: 'active',
      budget: BUDGET,
    })
    expect(started.queue.active).toEqual(started.action)
    expect(started.queue.active.state).toBe('revised')

    expect(snapshot(original)).toBe(originalBefore)
    expect(snapshot(revision)).toBe(revisionBefore)
    expect(snapshot(candidate)).toBe(candidateBefore)
  })
})
