import { describe, expect, it } from 'vitest'
import { assemblePrevention, classifyActionDimensions } from '../../lib/prevention/assemble.mjs'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { assemblePreventionMetrics } from '../../lib/prevention/metrics.mjs'
import { freezeEvaluation } from '../../lib/prevention/evaluate.mjs'
import { startTrial } from '../../lib/prevention/trial.mjs'
import { verifyDetection } from '../../lib/prevention/verify.mjs'
import { evaluationSpec, freeze } from './fixtures/evaluation.mjs'
import { approvalInput, trendsProposal } from './fixtures/proposal.mjs'
import { detectionReplay } from './fixtures/replay.mjs'

const snapshot = (value) => JSON.stringify(value)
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

describe('classifyActionDimensions', () => {
  it('QNT-14 returns implemented, applied, verification, adoption, and outcomes separately and never a linear effective', () => {
    const action = freeze({
      ...approvedFrom(),
      state: 'implemented',
      implemented: true,
    })
    const verification = freeze({ status: 'unverified', kind: 'detection-replay' })
    const adoption = freeze({ status: 'withheld', denominator: { ids: [], count: 0 } })
    const outcomes = freeze({ status: 'not-evaluable', reason: 'completion-is-not-effectiveness' })
    const before = snapshot({ action, verification, adoption, outcomes })
    const dimensions = classifyActionDimensions({ action, verification, adoption, outcomes })
    expect(dimensions.implemented).toBe(true)
    expect(dimensions.applied).toBe(false)
    expect(dimensions.verification.status).toBe('unverified')
    expect(dimensions.verification.kind).toBe('detection-replay')
    expect(dimensions.adoption.status).toBe('withheld')
    expect(dimensions.outcomes.status).toBe('not-evaluable')
    expect(dimensions).not.toHaveProperty('effective')
    expect(snapshot(dimensions)).not.toMatch(/"effective"/)
    expect(snapshot({ action, verification, adoption, outcomes })).toBe(before)
  })
})

describe('assemblePrevention', () => {
  it('returns null when input.prevention is absent and does not mutate a present spec', () => {
    expect(assemblePrevention({})).toBeNull()
    expect(assemblePrevention()).toBeNull()
    const action = approvedFrom()
    const verification = verifyDetection({ action, replay: detectionReplay() })
    const started = startTrial({
      actions: freeze([action]),
      candidate: freeze({ ...action, access: { available: true } }),
      budget: BUDGET,
    })
    const spec = freeze({
      actions: [freeze({ ...started.action, verification })],
      asOf: '2026-09-11T00:00:00.000Z',
      evaluation: evaluationSpec(),
      eligibleSubsequent: [{ artifactId: 'a1' }, { artifactId: 'a2' }],
      applied: [{ artifactId: 'a1' }],
      unknownIds: [],
    })
    const before = snapshot(spec)
    const assembled = assemblePrevention({ prevention: spec })
    expect(assembled.actions[0].actionId).toBe(action.actionId)
    expect(assembled.trials.active.actionId).toBe(action.actionId)
    expect(assembled.evaluations.frozen).toBe(true)
    expect(assembled.metrics.some((row) => row.metricId === 'approval-completion-throughput')).toBe(true)
    expect(assembled.dossiers[0].reviewKind).toBe('self-review')
    expect(assembled.dimensions[0].verification.kind).toBe('detection-replay')
    expect(snapshot(spec)).toBe(before)
  })

  it('attaches recommendations from recommendDecision without changing metric arithmetic', () => {
    const action = approvedFrom()
    const spec = freeze({
      actions: [action],
      asOf: '2026-09-11T00:00:00.000Z',
    })
    const before = snapshot(spec)
    const assembled = assemblePrevention({ prevention: spec })
    const metrics = assemblePreventionMetrics({ ...spec, asOf: spec.asOf }).map((row) => ({
      metricId: row.metricId,
      status: row.status,
      value: row.value,
    }))
    expect(assembled.recommendations).toHaveLength(1)
    expect(assembled.recommendations[0].actionId).toBe(action.actionId)
    expect(assembled.recommendations[0].automaticReleaseClearance).toBe(false)
    expect(assembled.metrics.map((row) => ({
      metricId: row.metricId,
      status: row.status,
      value: row.value,
    }))).toEqual(metrics)
    expect(snapshot(spec)).toBe(before)
  })

  it('QNT-16 freezeEvaluation fields survive assemblePrevention', () => {
    const frozen = freezeEvaluation(evaluationSpec())
    const spec = freeze({
      actions: [approvedFrom()],
      evaluation: frozen.evaluation,
    })
    const assembled = assemblePrevention({ prevention: spec })
    expect(assembled.evaluations.observationHorizon).toBe(60)
    expect(assembled.evaluations.adoptionStart).toBe(frozen.evaluation.adoptionStart)
    expect(assembled.evaluations.checkpoint).toBe(frozen.evaluation.checkpoint)
    expect(assembled.evaluations.frozen).toBe(true)
  })
})
