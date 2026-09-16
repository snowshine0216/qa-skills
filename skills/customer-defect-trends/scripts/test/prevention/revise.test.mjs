import { describe, expect, it } from 'vitest'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { isMaterialScopeChange, reviseAction } from '../../lib/prevention/revise.mjs'
import { startTrial } from '../../lib/prevention/trial.mjs'
import { approvalInput, freeze, trendsProposal } from './fixtures/proposal.mjs'

const snapshot = (value) => JSON.stringify(value)

const BUDGET = freeze({
  scope: { artifacts: ['lib-a'] },
  effort: 3,
  timeBudget: 10,
  checkpoint: '2026-10-15T00:00:00.000Z',
})

const approvedAction = (proposalOverrides = {}) => {
  const proposal = trendsProposal(proposalOverrides)
  const result = approveAction({ proposal, approval: approvalInput(proposal) })
  return freeze(result.action)
}

const materialBody = (value) => ({
  actionType: value.actionType,
  supportedGap: value.supportedGap,
  hypothesis: value.hypothesis,
  scope: value.scope,
})

describe('reviseAction', () => {
  it('QNT-15 One-active-trial guard, effort/checkpoint prerequisites, renewed approval for material scope changes, and history-preserving claim withdrawal', () => {
    const original = approvedAction()
    const started = startTrial({
      actions: freeze([original]),
      candidate: freeze({ ...original, access: { available: true } }),
      budget: BUDGET,
    })
    const action = freeze(started.action)
    const actionBefore = snapshot(action)

    const intendedCheckOnly = freeze({
      ...action,
      intendedCheck: { checkId: 'chk-2', kind: 'detection-replay' },
    })
    expect(isMaterialScopeChange(action, intendedCheckOnly)).toBe(false)
    expect(digestOf(materialBody(action))).toBe(digestOf(materialBody(intendedCheckOnly)))

    const checkRevision = freeze({
      intendedCheck: { checkId: 'chk-2', kind: 'detection-replay' },
    })
    const checkRevisionBefore = snapshot(checkRevision)
    const nonMaterial = reviseAction({ action, revision: checkRevision })
    expect(nonMaterial.revised).toBe(true)
    expect(nonMaterial.action.state).toBe('revised')
    expect(nonMaterial.action.intendedCheck).toEqual(checkRevision.intendedCheck)
    expect(nonMaterial.action.scope).toEqual(action.scope)
    expect(nonMaterial.action.version).toBe(action.version)
    expect(nonMaterial.action.digest).toBe(action.digest)
    expect(nonMaterial.action.trialStatus).toBe('active')
    expect(nonMaterial.action.history).toEqual(expect.arrayContaining([action.approval]))
    expect(nonMaterial.action.history).toEqual(expect.arrayContaining([
      expect.objectContaining({
        version: action.version,
        digest: action.digest,
        scope: action.scope,
      }),
    ]))
    expect(snapshot(checkRevision)).toBe(checkRevisionBefore)

    const revision = freeze({
      version: 'v2',
      digest: 'gap-miner-digest-v2',
      evidenceDigest: 'evidence-digest-v2',
      actionType: action.actionType,
      supportedGap: action.supportedGap,
      hypothesis: action.hypothesis,
      scope: { artifacts: ['lib-b'], surfaces: ['delivery'] },
      intendedCheck: action.intendedCheck,
    })
    const revisionBefore = snapshot(revision)
    expect(isMaterialScopeChange(action, revision)).toBe(true)
    expect(digestOf(materialBody(action))).not.toBe(digestOf(materialBody(revision)))

    expect(reviseAction({ action, revision })).toEqual({
      revised: false,
      reason: 'renewed-approval-required',
    })

    const staleApproval = approvalInput(action)
    const staleBefore = snapshot(staleApproval)
    expect(reviseAction({ action, revision, approval: staleApproval })).toEqual({
      revised: false,
      reason: 'renewed-approval-required',
    })
    expect(snapshot(staleApproval)).toBe(staleBefore)

    const renewedApproval = approvalInput({
      proposalId: action.proposalId,
      version: revision.version,
      digest: revision.digest,
      evidenceDigest: revision.evidenceDigest,
    })
    const renewedBefore = snapshot(renewedApproval)
    const revised = reviseAction({ action, revision, approval: renewedApproval })
    expect(revised.revised).toBe(true)
    expect(revised.action.state).toBe('revised')
    expect(revised.action.version).toBe('v2')
    expect(revised.action.digest).toBe(revision.digest)
    expect(revised.action.evidenceDigest).toBe(revision.evidenceDigest)
    expect(revised.action.scope).toEqual(revision.scope)
    expect(revised.action.trialStatus).toBe('active')
    expect(revised.action.approval.proposalVersion).toBe('v2')
    expect(revised.action.approval.proposalDigest).toBe(revision.digest)
    expect(revised.action.history).toEqual(expect.arrayContaining([action.approval]))
    expect(revised.action.history).toEqual(expect.arrayContaining([
      expect.objectContaining({
        version: action.version,
        digest: action.digest,
        evidenceDigest: action.evidenceDigest,
        scope: action.scope,
        state: action.state,
        approval: action.approval,
      }),
    ]))
    expect(revised.action.history.length).toBeGreaterThan(action.history.length)

    expect(snapshot(action)).toBe(actionBefore)
    expect(snapshot(revision)).toBe(revisionBefore)
    expect(snapshot(renewedApproval)).toBe(renewedBefore)
  })
})
