import { describe, expect, it } from 'vitest'
import { reconcileProposalMetrics } from '../../lib/proposal/metrics.mjs'
import {
  acceptedDecision, ASOF, BUNDLE, createProposalBundle, evaluationRow, frozenEvaluation,
  PCHEN, pendingDecision, reviewDecision, XUYIN, YAOLLI,
} from './fixtures.mjs'

const rate = (value, numerator, denominator) => ({ value, numerator, denominator, sampleSize: denominator })
const first = (rows, overrides = {}) => reconcileProposalMetrics({
  evaluation: frozenEvaluation(rows, overrides),
}).cohorts[0]
const command = (commandId, selectedAccountId) => ({ commandId, completed: true, selectedAccountId })
const exception = {
  disposition: 'qe_poc_not_applicable_policy_exception',
  proposedQePOC: null, proposalConfidence: null, abstentionReason: null,
}
const ineligible = {
  disposition: 'not_proposal_eligible',
  proposedQePOC: null, proposalConfidence: null, abstentionReason: null,
}

describe('reconcileProposalMetrics', () => {
  it('renders zero denominators as null and never as 0%', () => {
    const cohort = first([evaluationRow({
      decision: reviewDecision(), processedBy: [], processingEvidenceStatus: 'complete',
    })])
    expect(cohort.proposalAccuracy).toEqual(rate(null, 0, 0))
    expect(cohort.overrideRate).toEqual(rate(null, 0, 0))
    expect(cohort.assignmentProcessorCoverage).toEqual(rate(null, 0, 0))
    expect(cohort.proposalAccuracy.value).toBeNull()
    expect(JSON.stringify(cohort)).not.toMatch(/"proposalAccuracy":\{[^}]*"value":0/)
  })

  it('counts decided and pending terminal outcomes separately', () => {
    const cohort = first([
      evaluationRow({ issueKey: 'BCDA-1', decision: acceptedDecision() }),
      evaluationRow({ issueKey: 'BCDA-2', decision: reviewDecision() }),
      evaluationRow({ issueKey: 'BCDA-3', decision: pendingDecision(), processedBy: [] }),
    ])
    expect(cohort).toMatchObject({ decidedCount: 2, pendingCount: 1, pendingCorrectnessCount: 0 })
  })

  it('reports accepted coverage and abstention over proposal-applicable terminals', () => {
    const cohort = first([
      evaluationRow({ issueKey: 'BCDA-1', decision: acceptedDecision() }),
      evaluationRow({ issueKey: 'BCDA-2', decision: reviewDecision() }),
      evaluationRow({ issueKey: 'BCDA-3', decision: exception, processedBy: [] }),
    ])
    expect(cohort.acceptedProposalCoverage).toEqual(rate(0.5, 1, 2))
    expect(cohort.abstentionRate).toEqual(rate(0.5, 1, 2))
    expect(cohort.decidedCount).toBe(3)
  })

  it('counts not_proposal_eligible as decided without entering applicable denominators', () => {
    const cohort = first([
      evaluationRow({ issueKey: 'BCDA-1', decision: acceptedDecision() }),
      evaluationRow({ issueKey: 'BCDA-2', decision: reviewDecision() }),
      evaluationRow({ issueKey: 'BCDA-3', decision: ineligible, processedBy: [] }),
    ])
    expect(cohort.acceptedProposalCoverage).toEqual(rate(0.5, 1, 2))
    expect(cohort.abstentionRate).toEqual(rate(0.5, 1, 2))
    expect(cohort.decidedCount).toBe(3)
  })

  it('reports override and assignment-processor coverage from completed commands', () => {
    const cohort = first([
      evaluationRow({ issueKey: 'BCDA-1', decision: acceptedDecision(XUYIN), assignmentCommands: [command('cmd-1', YAOLLI)] }),
      evaluationRow({ issueKey: 'BCDA-2', decision: acceptedDecision(XUYIN), assignmentCommands: [command('cmd-2', XUYIN)] }),
      evaluationRow({
        issueKey: 'BCDA-3', decision: reviewDecision(), processedBy: [], assignmentCommands: [command('cmd-3', PCHEN)],
      }),
    ])
    expect(cohort.overrideRate).toEqual(rate(0.5, 1, 2))
    expect(cohort.assignmentProcessorCoverage).toEqual(rate(2 / 3, 2, 3))
  })

  it('scores any-match correctness only on complete non-empty processedBy', () => {
    const cohort = first([
      evaluationRow({
        issueKey: 'BCDA-hit', decision: acceptedDecision(XUYIN),
        processedBy: [{ accountId: YAOLLI }, { accountId: XUYIN }],
      }),
      evaluationRow({ issueKey: 'BCDA-miss', decision: acceptedDecision(XUYIN), processedBy: [{ accountId: YAOLLI }] }),
      evaluationRow({
        issueKey: 'BCDA-empty', decision: acceptedDecision(XUYIN), processedBy: [], processingEvidenceStatus: 'complete',
      }),
      evaluationRow({
        issueKey: 'BCDA-open', decision: acceptedDecision(XUYIN), processedBy: [], processingEvidenceStatus: 'unresolved',
      }),
    ])
    expect(cohort.rows.map((row) => row.proposalCorrectness)).toEqual([true, false, null, null])
    expect(cohort.proposalAccuracy).toEqual(rate(0.5, 1, 2))
    expect(cohort.pendingCorrectnessCount).toBe(2)
  })

  it('counts a processed issue once per issueKey, lifecycleGeneration, and asOfCutoff', () => {
    const cohort = first([
      evaluationRow({ comments: [{ accountId: XUYIN, commentId: 'c1' }, { accountId: XUYIN, commentId: 'c2' }] }),
      evaluationRow({ lifecycleGeneration: 2, issueFingerprint: 'gen-2' }),
      evaluationRow({ asOfCutoff: '2026-08-11T00:00:00.000Z', issueFingerprint: 'later', processedBy: [{ accountId: YAOLLI }] }),
    ])
    expect(cohort.processedIssueCount).toBe(3)
    expect(cohort.perQeProcessedCounts).toEqual({ [XUYIN]: 2, [YAOLLI]: 1 })
    expect(cohort.asOfCutoff).toBe(ASOF)
  })

  it('keeps unresolved empty arrays out of processed and no-processing-observed', () => {
    const cohort = first([
      evaluationRow({ processedBy: [{ accountId: XUYIN }] }),
      evaluationRow({ issueKey: 'BCDA-none', processedBy: [], processingEvidenceStatus: 'complete', decision: reviewDecision() }),
      evaluationRow({ issueKey: 'BCDA-open', processedBy: [], processingEvidenceStatus: 'unresolved', decision: reviewDecision() }),
    ])
    expect(cohort).toMatchObject({ processedIssueCount: 1, noProcessingObservedCount: 1, unresolvedCount: 1 })
  })

  it('attributes one processed generation to each distinct QE and counts multi-QE generations', () => {
    const cohort = first([
      evaluationRow({
        processedBy: [{ accountId: XUYIN }, { accountId: YAOLLI }, { accountId: XUYIN }],
        comments: [
          { accountId: XUYIN, commentId: 'c1' }, { accountId: XUYIN, commentId: 'c2' }, { accountId: YAOLLI, commentId: 'c3' },
        ],
      }),
      evaluationRow({ issueKey: 'BCDA-2', processedBy: [{ accountId: XUYIN }] }),
    ])
    expect(cohort.processedIssueCount).toBe(2)
    expect(cohort.multiQeProcessedCount).toBe(1)
    expect(cohort.perQeProcessedCounts).toEqual({ [XUYIN]: 2, [YAOLLI]: 1 })
  })

  it('dedupes repeated comments for the same generation instead of recounting', () => {
    const cohort = first([
      evaluationRow({ comments: [{ accountId: XUYIN, commentId: 'c1' }] }),
      evaluationRow({ comments: [{ accountId: XUYIN, commentId: 'c2' }] }),
    ])
    expect(cohort.processedIssueCount).toBe(1)
    expect(cohort.perQeProcessedCounts).toEqual({ [XUYIN]: 1 })
    expect(cohort.multiQeProcessedCount).toBe(0)
    expect(cohort.acceptedProposalCoverage).toEqual(rate(null, 0, 0))
  })

  it('does not count processors observed after the as-of cutoff', () => {
    const cohort = first([evaluationRow({
      processedBy: [
        { accountId: XUYIN, firstProcessedAt: '2026-08-09T00:00:00.000Z' },
        { accountId: YAOLLI, firstProcessedAt: '2026-08-11T00:00:00.000Z' },
      ],
    })])
    expect(cohort.processedIssueCount).toBe(1)
    expect(cohort.perQeProcessedCounts).toEqual({ [XUYIN]: 1 })
    expect(cohort.multiQeProcessedCount).toBe(0)
  })

  it('does not pool metrics across version bundles', () => {
    const other = createProposalBundle({ reducerVersion: 'proposal-reducer-v2' })
    const result = reconcileProposalMetrics({
      evaluation: frozenEvaluation([
        evaluationRow({ decision: acceptedDecision(XUYIN) }),
        evaluationRow({
          issueKey: 'BCDA-2', versionBundleId: other.versionBundleId, cohortId: 'holdout-v2',
          decision: acceptedDecision(YAOLLI), processedBy: [{ accountId: XUYIN }],
        }),
      ]),
    })
    expect(result).toMatchObject({ crossCohortPoolCount: 0, zeroDenominatorRenderedNull: true, metricMismatchCount: 0 })
    expect(result).not.toHaveProperty('proposalAccuracy')
    const primary = result.cohorts.find((row) => row.versionBundleId === BUNDLE.versionBundleId)
    const secondary = result.cohorts.find((row) => row.versionBundleId === other.versionBundleId)
    expect(primary.proposalAccuracy).toEqual(rate(1, 1, 1))
    expect(secondary.proposalAccuracy).toEqual(rate(0, 0, 1))
  })
})
