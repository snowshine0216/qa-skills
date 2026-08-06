import { describe, expect, it } from 'vitest'
import { buildExperimentComparison, buildObservedCoverage, scoreArm } from '../lib/scoring.mjs'

const weights = Object.freeze({ obligation_recall: 0.5, evidence_faithfulness: 0.2, deterministic_quality: 0.2, efficiency: 0.1 })
const candidate = Object.freeze({ status: 'candidate', obligations: [{ obligation_id: 'O-001', priority: 'P1', source_family: 'jira' }] })

describe('ablation v4 scoring', () => {
  it('keeps the BCIN-8194 candidate visible but unscored', () => {
    expect(scoreArm({ golden: candidate, observed: {}, weights })).toMatchObject({ score_status: 'unscored', total: null })
  })

  it('scores approved obligations and enforces required-family/P0-P1 gates', () => {
    const golden = {
      status: 'approved',
      obligations: [
        { obligation_id: 'O-001', priority: 'P1', source_family: 'jira' },
        { obligation_id: 'O-002', priority: 'P2', source_family: 'figma' },
      ],
    }
    const observed = {
      covered_obligation_ids: ['O-001', 'O-002'],
      traced_source_families: ['jira', 'figma'],
      required_source_families: ['jira', 'figma'],
      deterministic_quality: 1,
      efficiency: 0.5,
    }
    expect(scoreArm({ golden, observed, weights })).toMatchObject({ score_status: 'scored', total: 0.95, hard_gate_passed: true })
    const failed = scoreArm({ golden, observed: { ...observed, covered_obligation_ids: ['O-002'] }, weights })
    expect(failed.hard_gate_passed).toBe(false)
    expect(failed.hard_gate_failures).toContain('missed required obligation O-001')
  })

  it('builds an aggregate comparison without naming a winner while any arm is unscored', () => {
    const comparison = buildExperimentComparison([
      { arm_id: 'control', score_status: 'unscored', total: null },
      { arm_id: 'template-only', score_status: 'unscored', total: null },
      { arm_id: 'dynamic-lt5', score_status: 'unscored', total: null },
    ])
    expect(comparison).toMatchObject({ score_status: 'unscored', winner_arm_id: null })
    expect(comparison.arms).toHaveLength(3)
  })

  it('ranks all three arms only after every score is approved and scored', () => {
    const comparison = buildExperimentComparison([
      { arm_id: 'control', score_status: 'scored', total: 0.7, hard_gate_passed: true, golden_sha256: 'same' },
      { arm_id: 'template-only', score_status: 'scored', total: 0.8, hard_gate_passed: true, golden_sha256: 'same' },
      { arm_id: 'dynamic-lt5', score_status: 'scored', total: 0.9, hard_gate_passed: true, golden_sha256: 'same' },
    ])
    expect(comparison).toMatchObject({ score_status: 'scored', winner_arm_id: 'dynamic-lt5' })
  })

  it('never selects a hard-gate failure and rejects mixed golden digests', () => {
    const scores = [
      { arm_id: 'control', score_status: 'scored', total: 0.7, hard_gate_passed: true, golden_sha256: 'same' },
      { arm_id: 'template-only', score_status: 'scored', total: 0.99, hard_gate_passed: false, golden_sha256: 'same' },
      { arm_id: 'dynamic-lt5', score_status: 'scored', total: 0.8, hard_gate_passed: true, golden_sha256: 'same' },
    ]
    expect(buildExperimentComparison(scores).winner_arm_id).toBe('dynamic-lt5')
    expect(buildExperimentComparison([{ ...scores[0], golden_sha256: 'different' }, ...scores.slice(1)]))
      .toMatchObject({ score_status: 'invalid', winner_arm_id: null })
  })

  it('uses explicit human coverage mappings, never lexical plan matches, for approved scoring', () => {
    const golden = { obligations: [{ obligation_id: 'O-001' }, { obligation_id: 'O-002' }] }
    const coverage = {
      obligations: [
        { obligation_id: 'O-001', covered: true, source_references: ['scenario-1'] },
        { obligation_id: 'O-002', covered: false, source_references: [] },
      ],
      traced_source_families: ['jira', 'confluence'],
    }
    expect(buildObservedCoverage({ golden, coverage, requiredSourceFamilies: ['jira', 'confluence'], deterministicQuality: 1, efficiency: 0.5 }))
      .toMatchObject({ covered_obligation_ids: ['O-001'], traced_source_families: ['jira', 'confluence'] })
    expect(() => buildObservedCoverage({ golden, coverage: { obligations: [] }, requiredSourceFamilies: [], deterministicQuality: 1, efficiency: 1 }))
      .toThrow(/missing explicit adjudication/i)
  })
})
