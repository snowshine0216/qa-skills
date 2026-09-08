import { describe, expect, it } from 'vitest'
import { goldenTwoByTwoRows } from '../analytics/fixtures/contrasts.mjs'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { freezeEvaluation } from '../../lib/prevention/evaluate.mjs'
import {
  assemblePreventionMetrics,
  measureDetectionVerification,
  measureProcessVerification,
  measureRepairVerification,
  measureThroughput,
} from '../../lib/prevention/metrics.mjs'
import { ACTION_STATES } from '../../lib/prevention/schema.mjs'
import {
  DAY_90,
  evaluationSpec,
  freeze,
  occurrence,
} from './fixtures/evaluation.mjs'
import { approvalInput, CREATED_AT, trendsProposal } from './fixtures/proposal.mjs'

const snapshot = (value) => JSON.stringify(value)
const AS_OF = '2026-09-11T00:00:00.000Z'

const approvedFrom = (overrides) => {
  const proposal = trendsProposal(overrides)
  return freeze(approveAction({
    proposal,
    approval: approvalInput(proposal),
  }).action)
}

const withState = (action, extra) => freeze({ ...action, ...extra })

describe('measureThroughput', () => {
  it('counts every ACTION_STATES bucket and openAgeDays only for non-closed states', () => {
    const approved = approvedFrom()
    const implemented = withState(approvedFrom({
      proposalId: 'prev-implemented',
      digest: 'digest-implemented',
      evidenceDigest: 'evidence-implemented',
    }), { state: 'implemented' })
    const withdrawn = withState(approvedFrom({
      proposalId: 'prev-withdrawn',
      digest: 'digest-withdrawn',
      evidenceDigest: 'evidence-withdrawn',
    }), { state: 'withdrawn' })
    const rejected = freeze({
      ...trendsProposal({ proposalId: 'prev-rejected' }),
      actionId: 'prev-rejected',
      state: 'rejected',
      createdAt: CREATED_AT,
    })
    const actions = freeze([approved, implemented, withdrawn, rejected])
    const before = snapshot(actions)
    const record = measureThroughput({ actions, asOf: AS_OF })
    expect(record.metricId).toBe('approval-completion-throughput')
    expect(record.unit).toBe('count')
    expect(record.status).toBe('computed')
    expect(Object.keys(record.countsByState).sort()).toEqual([...ACTION_STATES].sort())
    expect(record.countsByState.approved).toBe(1)
    expect(record.countsByState.implemented).toBe(1)
    expect(record.countsByState.withdrawn).toBe(1)
    expect(record.countsByState.rejected).toBe(1)
    expect(record.openAgeDays.map((row) => row.actionId).sort()).toEqual([
      approved.actionId,
      implemented.actionId,
    ].sort())
    expect(record.openAgeDays.every((row) => row.days === 10)).toBe(true)
    expect(snapshot(actions)).toBe(before)
  })
})

describe('verification metrics', () => {
  it('QNT-14 detection, process, and repair verification stay on distinct metric ids', () => {
    const detectionVerified = withState(approvedFrom(), {
      verification: { status: 'verified', kind: 'detection-replay' },
    })
    const detectionUnverified = withState(approvedFrom({
      proposalId: 'prev-detect-unknown',
      digest: 'digest-detect-unknown',
      evidenceDigest: 'evidence-detect-unknown',
    }), {})
    const detectionIneligible = withState(approvedFrom({
      proposalId: 'prev-detect-ineligible',
      digest: 'digest-detect-ineligible',
      evidenceDigest: 'evidence-detect-ineligible',
    }), {
      replayEligible: false,
      verification: { status: 'verified', kind: 'detection-replay' },
    })
    const processVerified = withState(approvedFrom({
      proposalId: 'prev-process',
      digest: 'digest-process',
      evidenceDigest: 'evidence-process',
      actionType: 'execution-selection',
    }), {
      verification: { status: 'verified', kind: 'process-rehearsal' },
    })
    const repairVerified = withState(approvedFrom({
      proposalId: 'prev-repair',
      digest: 'digest-repair',
      evidenceDigest: 'evidence-repair',
      actionType: 'evidence-repair',
    }), {
      verification: { status: 'verified', kind: 'evidence-repair' },
      restoration: { identityRestored: true, completenessRestored: true, scope: { artifacts: ['lib-a'] } },
    })
    const actions = freeze([
      detectionVerified,
      detectionUnverified,
      detectionIneligible,
      processVerified,
      repairVerified,
    ])
    const before = snapshot(actions)
    const detection = measureDetectionVerification({ actions })
    const process = measureProcessVerification({ actions })
    const repair = measureRepairVerification({ actions })
    expect(detection.metricId).toBe('mechanism-detection-verification')
    expect(detection.unit).toBe('share')
    expect(detection.numerator.count).toBe(1)
    expect(detection.denominator.count).toBe(2)
    expect(detection.ineligible.count).toBe(1)
    expect(detection.unknown.count).toBe(1)
    expect(process.metricId).toBe('process-control-verification')
    expect(process.numerator.count).toBe(1)
    expect(process.denominator.count).toBe(1)
    expect(repair.metricId).toBe('evidence-repair-verification')
    expect(repair.preventsDefects).toBe(false)
    expect(repair.numerator.count).toBe(1)
    expect(repair.denominator.count).toBe(1)
    expect(snapshot(actions)).toBe(before)
  })
})

describe('assemblePreventionMetrics', () => {
  it('QNT-16 includes adoption, recurrence, and association comparison without a causal savings value', () => {
    const rows = goldenTwoByTwoRows()
    const adoptedRows = freeze(rows.filter((row) => row.factor === true))
    const comparisonRows = freeze(rows.filter((row) => row.factor === false))
    const frozen = freezeEvaluation(evaluationSpec())
    const eligibleSubsequent = freeze([
      { artifactId: 'a1' },
      { artifactId: 'a2' },
      { artifactId: 'a3' },
      { artifactId: 'a4' },
      { artifactId: 'a5' },
    ])
    const applied = freeze([{ artifactId: 'a1' }, { artifactId: 'a2' }])
    const unknownIds = freeze(['a5'])
    const input = freeze({
      actions: [approvedFrom()],
      asOf: DAY_90,
      eligibleSubsequent,
      applied,
      unknownIds,
      evaluation: frozen.evaluation,
      occurrences: [occurrence()],
      exposure: { quantity: 20, unit: 'change' },
      adoptedRows,
      comparisonRows,
    })
    const before = snapshot(input)
    const metrics = assemblePreventionMetrics(input)
    const byId = Object.fromEntries(metrics.map((row) => [row.metricId, row]))
    expect(byId['control-adoption'].denominator.ids).toEqual(['a1', 'a2', 'a3', 'a4', 'a5'])
    expect(byId['control-adoption'].denominator.ids).toContain('a5')
    expect(byId.recurrence.metricId).toBe('recurrence')
    expect(byId['observed-outcome-comparison'].claimKind).toBe('association')
    expect(byId['observed-outcome-comparison'].causalSavings.value).toBeNull()
    expect(byId['observed-outcome-comparison'].causalSavings.status).toBe('withheld')
    expect(snapshot(input)).toBe(before)
  })
})
