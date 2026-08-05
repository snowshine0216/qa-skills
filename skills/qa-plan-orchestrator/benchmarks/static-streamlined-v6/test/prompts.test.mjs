import { describe, expect, it } from 'vitest'
import { buildGenerationPrompt } from '../lib/prompts.mjs'
import { inputPathsForResponsibility } from '../lib/sourceInputContract.mjs'

const manifest = (responsibility, outputs) => ({
  call_manifest_schema_version: 1, profile_id: 'static-s4', profile_revision: 2, cohort_generation: 1,
  profile_sha256: 'a'.repeat(64), trial_id: 'trial-1', sequence_index: 1, responsibility, call_budget: 4,
  run_dir: '/tmp/qpo-v6/trial-1',
  input_paths: [{ path: 'source_snapshot.json', sha256: 'b'.repeat(64) }], output_paths: outputs,
})

describe('profile-bound generation prompts', () => {
  it('keeps responsibility input declarations immutable', () => {
    const paths = inputPathsForResponsibility('coverage_spine', 'static-s4')
    expect(Object.isFrozen(paths)).toBe(true)
    expect(() => paths.splice(0, 1)).toThrow()
    expect(inputPathsForResponsibility('coverage_spine', 'static-s4')).toContain('source_snapshot.json')
  })

  it('states the executable ledger and matrix contracts without granting routing authority', () => {
    const prompt = buildGenerationPrompt({
      basePrompt: 'Build coverage.',
      manifest: manifest('coverage_package', ['coverage_ledger.json', 'coverage_ledger.md', 'matrix_coverage.json', 'qa_plan_draft.md']),
    })
    expect(prompt).toContain('coverage_ledger_schema_version: 1')
    expect(prompt).toContain('coordinate_id, disposition, source_refs, risk_ids, scenario_ids, declared_interactions, boundary_values, execution_route, observable_oracle')
    expect(prompt).toContain('matrix_coverage_schema_version: 1')
    expect(prompt).toContain('No generated field can select or skip a call')
  })

  it('names every exact absolute execution input and mandatory output destination', () => {
    const outputs = ['coverage_ledger.json', 'coverage_ledger.md', 'matrix_coverage.json', 'qa_plan_draft.md']
    const prompt = buildGenerationPrompt({ basePrompt: 'Build coverage.', manifest: manifest('coverage_package', outputs) })
    expect(prompt).toContain('/tmp/qpo-v6/trial-1/source_snapshot.json')
    for (const output of outputs) expect(prompt).toContain(`/tmp/qpo-v6/trial-1/${output}`)
  })

  it('states audit closure and final benchmark authorization contracts', () => {
    const audit = buildGenerationPrompt({
      basePrompt: 'Audit.',
      manifest: manifest('unified_audit', ['audit_package.json', 'audit_package.md', 'checkpoint_review.json']),
    })
    expect(audit).toContain('coverage, xf, checkpoint, quality')
    expect(audit).toContain('scenario_exists | ledger_binding_exists | source_ref_exists | matrix_row_covered | journey_chain_exists | text_contains')
    const final = buildGenerationPrompt({
      basePrompt: 'Refactor.',
      manifest: manifest('final_refactor', ['qa_plan_final_candidate.md', 'finding_resolutions.json', 'final_validation.json']),
    })
    expect(final).toContain('finding_resolutions_schema_version: 1')
    expect(final).toContain('publish_authorization remains not_requested_benchmark')
  })
})
