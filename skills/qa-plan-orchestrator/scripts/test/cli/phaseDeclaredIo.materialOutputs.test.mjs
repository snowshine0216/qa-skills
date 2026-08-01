import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { declaredPhaseIo } from '../../lib/cli/phaseDeclaredIo.mjs'

const RUN_DIR = '/tmp/material-outputs'
const FEATURE = 'BCIN-8194'
const outputs = (phaseId, task = {}, options = {}) => declaredPhaseIo(phaseId, FEATURE, RUN_DIR, task, options)
  .filter((entry) => entry.direction === 'out')
  .map((entry) => entry.path)

describe('producer-owned material output declarations', () => {
  it('declares both Phase 3 coverage-ledger artifacts', () => {
    expect(outputs('phase3')).toEqual([
      join(RUN_DIR, 'phase3_output.md'),
      join(RUN_DIR, 'context', `coverage_ledger_${FEATURE}.md`),
      join(RUN_DIR, 'context', `coverage_ledger_${FEATURE}.json`),
    ])
  })

  it('declares every Phase 0 material artifact', () => {
    expect(outputs('phase0', { wiki_knowledge_artifact_written: true })).toEqual([
      join(RUN_DIR, 'task.json'),
      join(RUN_DIR, 'run.json'),
      join(RUN_DIR, 'context', `wiki_knowledge_${FEATURE}.md`),
      join(RUN_DIR, 'context', `runtime_setup_${FEATURE}.json`),
      join(RUN_DIR, 'context', `runtime_setup_${FEATURE}.md`),
      join(RUN_DIR, 'context', `request_fulfillment_${FEATURE}.json`),
      join(RUN_DIR, 'context', `request_fulfillment_${FEATURE}.md`),
      join(RUN_DIR, 'context', `evidence_state_${FEATURE}.json`),
      join(RUN_DIR, 'context', `supporting_issue_request_${FEATURE}.md`),
    ])
  })

  it('omits the conditional Phase 0 wiki artifact when retrieval wrote no matches', () => {
    expect(outputs('phase0', { wiki_knowledge_artifact_written: false }))
      .not.toContain(join(RUN_DIR, 'context', `wiki_knowledge_${FEATURE}.md`))
  })

  it('declares Phase 4c group results, transformed draft, and preservation audit', () => {
    const task = { phase4c_round: 0, compress_groups: [{ gid: 'g0', members: ['A', 'B'] }] }
    expect(outputs('phase4c', task)).toEqual([
      join(RUN_DIR, 'compress_group_g0_r1.json'),
      join(RUN_DIR, 'drafts', 'qa_plan_phase4c_r1.md'),
      join(RUN_DIR, 'context', `coverage_preservation_audit_phase4c_r1.json`),
    ])
  })

  it('declares the Phase 4b transformed draft beside its cached agent output', () => {
    expect(outputs('phase4b', { phase4b_round: 0 })).toEqual([
      join(RUN_DIR, 'phase4b_output_r1.md'),
      join(RUN_DIR, 'drafts', 'qa_plan_phase4b_r1.md'),
    ])
  })

  it('declares Phase 4.5 keyword, transformed-draft, summary, and invariant artifacts', () => {
    expect(outputs('phase4_5', { phase4_5_round: 0, phase4_5_material_outputs_written: true })).toEqual([
      join(RUN_DIR, 'xf_feature_keyword_bag.json'),
      join(RUN_DIR, 'drafts', 'qa_plan_phase4_5_r1.md'),
      join(RUN_DIR, 'xf_audit_summary.json'),
      join(RUN_DIR, 'invariants.json'),
    ])
  })

  it('declares no Phase 4.5 material outputs when the producer took the disabled branch', () => {
    expect(outputs('phase4_5', { phase4_5_material_outputs_written: false })).toEqual([])
  })

  it('declares all immutable Phase 5a review/refactor materials for the traced round', () => {
    expect(outputs('phase5a', {}, { round: 2 })).toEqual([
      join(RUN_DIR, 'phase5a_review_output_r2.md'),
      join(RUN_DIR, 'phase5a_refactor_output_r2.md'),
      join(RUN_DIR, 'context', `review_notes_${FEATURE}_phase5a_r2.md`),
      join(RUN_DIR, 'context', `review_delta_${FEATURE}_phase5a_r2.md`),
      join(RUN_DIR, 'drafts', 'qa_plan_phase5a_r2.md'),
    ])
  })

  it('declares all immutable Phase 5b checkpoint/refactor materials for the traced round', () => {
    expect(outputs('phase5b', {}, { round: 3 })).toEqual([
      join(RUN_DIR, 'phase5b_review_output_r3.md'),
      join(RUN_DIR, 'phase5b_refactor_output_r3.md'),
      join(RUN_DIR, 'context', `checkpoint_audit_${FEATURE}_phase5b_r3.md`),
      join(RUN_DIR, 'context', `checkpoint_delta_${FEATURE}_phase5b_r3.md`),
      join(RUN_DIR, 'drafts', 'qa_plan_phase5b_r3.md'),
    ])
  })

  it('declares Phase 6 draft and quality delta but omits an unwritten preservation sidecar', () => {
    expect(outputs('phase6', { phase6_preservation_audit_written: false }, { round: 2 })).toEqual([
      join(RUN_DIR, 'phase6_output_r2.md'),
      join(RUN_DIR, 'drafts', 'qa_plan_phase6_r2.md'),
      join(RUN_DIR, 'context', `quality_delta_${FEATURE}.md`),
    ])
  })

  it('declares the Phase 6 preservation sidecar only when the producer recorded it', () => {
    expect(outputs('phase6', { phase6_preservation_audit_written: true }, { round: 2 })).toEqual([
      join(RUN_DIR, 'phase6_output_r2.md'),
      join(RUN_DIR, 'drafts', 'qa_plan_phase6_r2.md'),
      join(RUN_DIR, 'context', `quality_delta_${FEATURE}.md`),
      join(RUN_DIR, 'coverage_preservation_audit_phase6_r2.json'),
    ])
  })
})
