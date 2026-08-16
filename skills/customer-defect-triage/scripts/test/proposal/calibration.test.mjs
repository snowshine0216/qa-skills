import { describe, expect, it } from 'vitest'
import { decideProposal } from '../../lib/proposal/decision.mjs'
import { calibrateConfidence } from '../../lib/proposal/calibration.mjs'
import {
  BUNDLE, TRANSFORM, candidate, createProposalBundle, decisionPolicy, evidenceHash,
  evaluationRow, frozenEvaluation, holdoutRows, validRanking, XUYIN,
} from './fixtures.mjs'

const WILSON_16_OF_16 = 0.8553614087323906
const WILSON_15_OF_15 = 0.8471922953898599
const CONFIDENCE_082 = 0.9183397445384054
const CONFIDENCE_073 = 0.8676111264579346

const calibrate = (rows, overrides = {}) => calibrateConfidence({
  evaluation: frozenEvaluation(rows, overrides),
  transform: overrides.transform ?? TRANSFORM,
  ...overrides,
})

const first = (rows, overrides) => calibrate(rows, overrides).cohorts[0]

describe('calibrateConfidence', () => {
  it('keeps raw scores as scores and emits versioned proposalConfidence', () => {
    const cohort = first(holdoutRows(16))
    const row = cohort.rows[0]

    expect(row.rawScore).toBe(0.82)
    expect(row.proposalConfidence).toBeCloseTo(CONFIDENCE_082, 12)
    expect(row.rawScore).not.toBe(row.proposalConfidence)
    expect(row).not.toHaveProperty('probability')
    expect(row.ranking.candidates[0]).not.toHaveProperty('probability')
    expect(cohort.transformVersion).toBe(TRANSFORM.version)
    expect(cohort.rawScoresPresentedAsProbabilities).toBe(false)
    expect(JSON.stringify({ rawScore: row.rawScore, ranking: row.ranking })).not.toMatch(/probabilit/i)
  })

  it('accepts only when calibrated confidence and computed lower bound both pass', () => {
    const passing = first(holdoutRows(16))
    const lowScore = validRanking({ candidates: [candidate(XUYIN, 0.73)] })
    const mixed = first([...holdoutRows(16), evaluationRow({
      issueKey: 'BCDA-low', ranking: lowScore, processedBy: [{ accountId: XUYIN }],
    })])

    expect(passing.acceptedSet.lowerBound).toBeCloseTo(WILSON_16_OF_16, 12)
    expect(passing.acceptedSet.lowerBound).toBeGreaterThanOrEqual(0.85)
    expect(passing.rows.every((row) => row.decision.disposition === 'accepted')).toBe(true)
    expect(mixed.rows.at(-1)).toMatchObject({
      rawScore: 0.73,
      decision: { disposition: 'human_review_required', proposedQePOC: null, abstentionReason: 'below_threshold' },
    })
    expect(mixed.rows.at(-1).proposalConfidence).toBeCloseTo(CONFIDENCE_073, 12)
    expect(mixed.rows.at(-1).proposalConfidence).toBeLessThan(0.9)
  })

  it('computes the accepted-set one-sided 95% lower precision bound', () => {
    const passing = first(holdoutRows(16))
    const failing = first(holdoutRows(15))

    expect(passing.acceptedSet).toMatchObject({
      size: 16, decidedCount: 16, correctCount: 16, precision: 1, passesGate: true,
    })
    expect(passing.acceptedSet.lowerBound).toBeCloseTo(WILSON_16_OF_16, 12)
    expect(failing.acceptedSet.lowerBound).toBeCloseTo(WILSON_15_OF_15, 12)
    expect(failing.acceptedSet.passesGate).toBe(false)
    expect(failing.rows.every((row) => row.decision.abstentionReason === 'below_threshold')).toBe(true)
    expect(failing.rows[0].proposalConfidence).toBeGreaterThanOrEqual(0.9)
  })

  it('renders a null lower bound when the accepted set has a zero decided denominator', () => {
    const pending = first(holdoutRows(16, { processingEvidenceStatus: 'unresolved', processedBy: [] }))

    expect(pending.acceptedSet).toMatchObject({
      size: 16, decidedCount: 0, correctCount: 0, precision: null, lowerBound: null, passesGate: false,
    })
    expect(pending.rows.every((row) => row.decision.disposition === 'human_review_required')).toBe(true)
  })

  it('does not pool the accepted-set bound across version bundles', () => {
    const other = createProposalBundle({ reducerVersion: 'proposal-reducer-v2' })
    const result = calibrate([
      ...holdoutRows(16),
      ...holdoutRows(15, { versionBundleId: other.versionBundleId, cohortId: 'holdout-v2' }),
    ])

    expect(result.crossCohortPoolCount).toBe(0)
    expect(result.cohorts).toHaveLength(2)
    const primary = result.cohorts.find((row) => row.versionBundleId === BUNDLE.versionBundleId)
    const secondary = result.cohorts.find((row) => row.versionBundleId === other.versionBundleId)
    expect(primary.acceptedSet.lowerBound).toBeCloseTo(WILSON_16_OF_16, 12)
    expect(secondary.acceptedSet.lowerBound).toBeCloseTo(WILSON_15_OF_15, 12)
    expect(primary.rows.every((row) => row.decision.disposition === 'accepted')).toBe(true)
    expect(secondary.rows.every((row) => row.decision.abstentionReason === 'below_threshold')).toBe(true)
  })

  it('consumes decideProposal instead of reimplementing acceptance', () => {
    const existing = decideProposal({
      ranking: validRanking(),
      confidence: 0.91,
      lowerBound: 0.86,
      policy: decisionPolicy(),
    })
    const cohort = first(holdoutRows(16, { policy: decisionPolicy({ existingDecision: existing }) }))

    expect(existing.disposition).toBe('accepted')
    expect(cohort.rows.every((row) => row.decision === existing || row.decision.disposition === 'accepted')).toBe(true)
    expect(cohort.rows[0].decision.proposedQePOC).toEqual({ accountId: XUYIN })
    expect(cohort.rows[0].decision.proposalConfidence).toBe(0.91)
  })

  it('fails closed when the versioned transform is missing or unknown', () => {
    const missing = first(holdoutRows(16), { transform: null })
    const unknown = first(holdoutRows(16), { transform: { version: 'x', kind: 'probability_label', a: 1, b: 0 } })

    expect(missing.rows[0]).toMatchObject({ rawScore: 0.82, proposalConfidence: null })
    expect(unknown.rows[0].proposalConfidence).toBeNull()
    expect(unknown.rows[0].decision.abstentionReason).toBe('below_threshold')
    expect(JSON.stringify(unknown.rows[0].ranking)).not.toMatch(/probabilit/i)
  })

  it('does not inflate the accepted-set bound with duplicate comment rows', () => {
    const unique = holdoutRows(15)
    const duplicate = evaluationRow({
      issueKey: unique[0].issueKey,
      lifecycleGeneration: unique[0].lifecycleGeneration,
      asOfCutoff: unique[0].asOfCutoff,
      issueFingerprint: unique[0].issueFingerprint,
      comments: [{ accountId: XUYIN, commentId: 'c-dup' }],
      policy: unique[0].policy,
    })
    const cohort = first([...unique, duplicate])

    expect(cohort.acceptedSet).toMatchObject({
      size: 15, decidedCount: 15, correctCount: 15, precision: 1, passesGate: false,
    })
    expect(cohort.acceptedSet.lowerBound).toBeCloseTo(WILSON_15_OF_15, 12)
    expect(cohort.rows.every((row) => row.decision.abstentionReason === 'below_threshold')).toBe(true)
  })

  it('does not treat post-cutoff-only processors as correctness-decided', () => {
    const postCutoff = {
      accountId: XUYIN, firstProcessedAt: '2026-08-11T00:00:00.000Z',
    }
    const allLate = first(holdoutRows(16, { processedBy: [postCutoff] }))
    const mixed = first([
      ...holdoutRows(15),
      evaluationRow({ issueKey: 'BCDA-late', processedBy: [postCutoff] }),
    ])

    expect(allLate.acceptedSet).toMatchObject({
      size: 16, decidedCount: 0, correctCount: 0, precision: null, lowerBound: null, passesGate: false,
    })
    expect(mixed.acceptedSet).toMatchObject({
      size: 16, decidedCount: 15, correctCount: 15, precision: 1, passesGate: false,
    })
    expect(mixed.acceptedSet.lowerBound).toBeCloseTo(WILSON_15_OF_15, 12)
    expect(mixed.rows.every((row) => row.decision.abstentionReason === 'below_threshold')).toBe(true)
  })

  it('returns an immutable calibration snapshot', () => {
    const result = calibrate(holdoutRows(16))

    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.cohorts[0])).toBe(true)
    expect(Object.isFrozen(result.cohorts[0].rows[0])).toBe(true)
    expect(result.cohorts[0].rows[0].ranking.candidates[0].evidenceHash).toBe(evidenceHash(XUYIN))
  })

  it('does not accept a processed holdout row without policy.alreadyProcessed', () => {
    const policy = { ...decisionPolicy() }
    delete policy.alreadyProcessed
    const cohort = first(holdoutRows(16, { processedBy: [{ accountId: XUYIN }], policy }))

    expect(policy).not.toHaveProperty('alreadyProcessed')
    expect(cohort.rows.every((row) => row.decision.disposition === 'not_proposal_eligible')).toBe(true)
    expect(cohort.rows[0].decision).toMatchObject({ proposedQePOC: null, abstentionReason: null })
    expect(cohort.rows[0].decision.disposition).not.toBe('accepted')
  })

  it('keeps an escalated scheduled row as a policy exception', () => {
    const policy = { ...decisionPolicy({ unscheduled: false }) }
    delete policy.escalated
    const cohort = first([evaluationRow({
      escalated: true, unscheduled: false, ranking: validRanking(), policy,
    })])

    expect(cohort.rows[0].decision).toMatchObject({
      disposition: 'qe_poc_not_applicable_policy_exception',
      proposedQePOC: null,
      abstentionReason: null,
    })
  })
})
