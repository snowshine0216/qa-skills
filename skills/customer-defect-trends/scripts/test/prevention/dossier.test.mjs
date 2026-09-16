import { describe, expect, it } from 'vitest'
import { goldenTwoByTwoRows } from '../analytics/fixtures/contrasts.mjs'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { buildPreventionDossier } from '../../lib/prevention/dossier.mjs'
import { freezeEvaluation, labelEffectiveness } from '../../lib/prevention/evaluate.mjs'
import { startTrial } from '../../lib/prevention/trial.mjs'
import {
  verifyDetection,
  verifyEvidenceRepair,
  verifyProcessControl,
} from '../../lib/prevention/verify.mjs'
import { withdrawClaim } from '../../lib/prevention/withdraw.mjs'
import { evaluationSpec, freeze, verifiedAdoption } from './fixtures/evaluation.mjs'
import { approvalInput, trendsProposal } from './fixtures/proposal.mjs'
import {
  detectionReplay,
  processRehearsal,
  repairRestoration,
} from './fixtures/replay.mjs'

const snapshot = (value) => JSON.stringify(value)
const NAMES = Object.freeze(['Acme Fixture Co'])
const RAW_NOTES = [
  'password: secret',
  'Authorization: Bearer abc',
  'Acme Fixture Co reported INC12345 SN999',
].join('\n')
const BUDGET = freeze({
  scope: { artifacts: ['lib-a'] },
  effort: 3,
  timeBudget: 10,
  checkpoint: '2026-10-15T00:00:00.000Z',
})

const approvedFrom = (overrides) => {
  const proposal = trendsProposal(overrides)
  return freeze(approveAction({
    proposal,
    approval: approvalInput(proposal),
  }).action)
}

describe('QNT-14 prevention dossier binds sole-user self-review and distinct verification kinds', () => {
  it('QNT-14 dossier shows sole-user binding, reviewKind self-review, independent-audit not satisfied, and actual verification kind for detection vs process vs repair', () => {
    const detectionAction = approvedFrom()
    const processAction = approvedFrom({
      proposalId: 'prev-process-1',
      digest: 'gap-miner-digest-process',
      evidenceDigest: 'evidence-digest-process',
      actionType: 'execution-selection',
      supportedGap: { id: 'gap-exec', kind: 'execution-selection' },
    })
    const repairAction = approvedFrom({
      proposalId: 'prev-repair-1',
      digest: 'gap-miner-digest-repair',
      evidenceDigest: 'evidence-digest-repair',
      actionType: 'evidence-repair',
      supportedGap: { id: 'gap-repair', kind: 'evidence-repair' },
    })
    const replay = detectionReplay()
    const rehearsal = processRehearsal()
    const restoration = repairRestoration()
    const detectionBefore = snapshot(detectionAction)
    const processBefore = snapshot(processAction)
    const repairBefore = snapshot(repairAction)

    const detection = buildPreventionDossier({
      action: detectionAction,
      verification: verifyDetection({ action: detectionAction, replay }),
      names: NAMES,
    })
    const process = buildPreventionDossier({
      action: processAction,
      verification: verifyProcessControl({ action: processAction, rehearsal, adoption: null }),
      names: NAMES,
    })
    const repair = buildPreventionDossier({
      action: repairAction,
      verification: verifyEvidenceRepair({ action: repairAction, restoration }),
      names: NAMES,
    })

    for (const [dossier, source] of [
      [detection, detectionAction],
      [process, processAction],
      [repair, repairAction],
    ]) {
      expect(dossier.approval.role).toBe('pilot-owner')
      expect(dossier.approval.approverId).toBe('pilot-owner')
      expect(dossier.approval.proposalVersion).toBe(source.version)
      expect(dossier.approval.proposalDigest).toBe(source.digest)
      expect(dossier.approval.evidenceDigest).toBe(source.evidenceDigest)
      expect(dossier.reviewKind).toBe('self-review')
      expect(dossier.independentAudit).toEqual({
        satisfied: false,
        reason: 'self-review-not-independent-audit',
      })
    }
    expect(detection.verification).toMatchObject({
      kind: 'detection-replay',
      status: 'verified',
    })
    expect(process.verification).toMatchObject({
      kind: 'process-rehearsal',
      status: 'verified',
    })
    expect(repair.verification).toMatchObject({
      kind: 'evidence-repair',
      status: 'verified',
      preventsDefects: false,
    })
    expect(snapshot(detectionAction)).toBe(detectionBefore)
    expect(snapshot(processAction)).toBe(processBefore)
    expect(snapshot(repairAction)).toBe(repairBefore)
  })
})

describe('INT-04 Raw names/credentials/incident IDs enter a source: sanitization remains intact', () => {
  it('dossier notes with password, Bearer token, Acme Fixture Co, INC12345 are stripped', () => {
    const action = approvedFrom()
    const outcomes = freeze({
      notes: RAW_NOTES,
      nextAction: 'revalidate INC12345 with Acme Fixture Co',
      costs: { note: 'password: secret billed to Acme Fixture Co' },
    })
    const hypothesis = freeze({
      id: 'missing-contract-validation',
      outcome: 'Acme Fixture Co escapes after INC12345',
    })
    const actionWithLeak = freeze({ ...action, hypothesis })
    const actionBefore = snapshot(actionWithLeak)
    const outcomesBefore = snapshot(outcomes)
    const dossier = buildPreventionDossier({
      action: actionWithLeak,
      outcomes,
      names: NAMES,
    })
    const payload = snapshot(dossier)
    expect(payload).not.toContain('secret')
    expect(payload).not.toContain('Bearer abc')
    expect(payload).not.toContain('Acme Fixture Co')
    expect(payload).not.toMatch(/INC12345/i)
    expect(payload).not.toMatch(/\bSN999\b/)
    expect(dossier.outcomes.notes).toContain('password: [REDACTED]')
    expect(dossier.outcomes.notes).toContain('Authorization: [REDACTED]')
    expect(snapshot(actionWithLeak)).toBe(actionBefore)
    expect(snapshot(outcomes)).toBe(outcomesBefore)
  })
})

describe('QNT-15 completion is not labelled effective in the dossier', () => {
  it('QNT-15 implemented completion without verification stays not-evaluable and never effective', () => {
    const approved = approvedFrom()
    const implemented = freeze({ ...approved, state: 'implemented', implemented: true })
    const before = snapshot(implemented)
    const dossier = buildPreventionDossier({ action: implemented, names: NAMES })
    expect(dossier.implemented).toBe(true)
    expect(dossier.effectiveness.label).toBe('not-evaluable')
    expect(dossier.effectiveness.reason).toBe('completion-is-not-effectiveness')
    expect(dossier.completionIsNotEffectiveness).toBe(true)
    expect(dossier.effectiveness.label).not.toBe('effective')
    expect(snapshot(dossier)).not.toMatch(/"effective"/)
    expect(snapshot(implemented)).toBe(before)
  })

  it('QNT-15 dossier/trial snapshot fields show one active trial, backlog, budget/checkpoint, and withdrawn history', () => {
    const detection = approvedFrom()
    const second = approvedFrom({
      proposalId: 'prev-proposal-2',
      digest: 'gap-miner-digest-bbb',
      evidenceDigest: 'evidence-digest-bbb',
    })
    const started = startTrial({
      actions: freeze([detection, second]),
      candidate: freeze({ ...detection, access: { available: true } }),
      budget: BUDGET,
    })
    const withdrawn = withdrawClaim({
      action: second,
      reason: 'contradictory-replay',
      evidence: freeze({ note: 'replay failed' }),
    })
    const verification = verifyDetection({ action: detection, replay: detectionReplay() })
    const dossier = buildPreventionDossier({
      action: started.action,
      verification,
      trial: started.queue,
      names: NAMES,
    })
    const withdrawnDossier = buildPreventionDossier({
      action: withdrawn.action,
      trial: started.queue,
      names: NAMES,
    })
    expect(dossier.trial.activeId).toBe(detection.actionId)
    expect(dossier.trial.backlogIds).toContain(second.actionId)
    expect(dossier.trial.budget).toEqual(BUDGET)
    expect(dossier.trial.checkpoint).toBe(BUDGET.checkpoint)
    expect(dossier.trial.status).toBe('active')
    expect(withdrawnDossier.currentClaim.status).toBe('withdrawn')
    expect(withdrawnDossier.currentClaim.reason).toBe('contradictory-replay')
    expect(withdrawnDossier.history).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'withdrawal', reason: 'contradictory-replay' }),
    ]))
    expect(withdrawnDossier.history[0]).toEqual(second.approval)
    expect(snapshot(dossier)).not.toMatch(/"effective"/)
  })

  it('QNT-15 blocked, insufficient-exposure, and completion-is-not-effectiveness stay visible without an effective label', () => {
    const approved = approvedFrom()
    const blocked = buildPreventionDossier({
      action: freeze({ ...approved, state: 'blocked' }),
      verification: freeze({
        status: 'blocked',
        kind: 'detection-replay',
        reason: 'replay-prerequisites-missing',
      }),
      names: NAMES,
    })
    const frozen = freezeEvaluation(evaluationSpec())
    const recurrence = freeze({
      metricId: 'recurrence',
      status: 'inconclusive',
      value: null,
      reason: 'insufficient-exposure',
    })
    const inconclusive = buildPreventionDossier({
      action: approved,
      verification: freeze({ status: 'verified', kind: 'detection-replay' }),
      adoption: verifiedAdoption().adoption,
      evaluation: frozen.evaluation,
      outcomes: freeze({ recurrence }),
      names: NAMES,
    })
    expect(blocked.blocked).toBe(true)
    expect(blocked.verification.status).toBe('blocked')
    expect(inconclusive.inconclusive).toBe(true)
    expect(inconclusive.recurrence.reason).toBe('insufficient-exposure')
    expect(inconclusive.effectiveness.label).toBe('inconclusive')
    expect(labelEffectiveness({
      verification: { status: 'verified', kind: 'detection-replay' },
      adoption: verifiedAdoption().adoption,
      recurrence,
    }).label).toBe('inconclusive')
    expect(snapshot(blocked)).not.toMatch(/"effective"/)
    expect(snapshot(inconclusive)).not.toMatch(/"effective"/)
  })
})

describe('QNT-16 dossier comparison stays an association with withheld causal savings', () => {
  it('QNT-16 golden association is claimKind association and causal savings value is null', () => {
    const action = approvedFrom()
    const rows = goldenTwoByTwoRows()
    const comparison = freeze({
      claimKind: 'association',
      table: { riskRatio: 6, riskDifference: 25, n11: 6, n10: 14, n01: 4, n00: 76 },
      status: 'computed',
    })
    const before = snapshot(rows)
    const dossier = buildPreventionDossier({
      action,
      outcomes: freeze({ comparison }),
      names: NAMES,
    })
    expect(dossier.comparison.claimKind).toBe('association')
    expect(dossier.causalSavings).toEqual({
      status: 'withheld',
      reason: 'causal-savings-not-estimated',
      value: null,
    })
    expect(dossier.causalSavings.value).toBeNull()
    expect(snapshot(rows)).toBe(before)
  })
})
