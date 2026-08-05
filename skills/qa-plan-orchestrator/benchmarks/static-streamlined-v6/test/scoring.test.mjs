import { describe, expect, it } from 'vitest'

const loadSubject = async () => import('../lib/scoring.mjs').catch(() => ({
  scoreAnalyst: () => ({ total: -1 }),
  scoreCohort: () => ({ verdict: 'module_missing' }),
}))

const perfectRun = (trialId, overrides = {}) => ({
  trial_id: trialId,
  contract_ok: true,
  profile_id: 'static-s4',
  profile_revision: 1,
  cohort_generation: 1,
  profile_sha256: 'a'.repeat(64),
  source_snapshot_sha256: 'b'.repeat(64),
  template_sha256: 'c'.repeat(64),
  matrix_registry_sha256: 'd'.repeat(64),
  prompt_bundle_sha256: 'e'.repeat(64),
  evaluator_prompt_sha256: '1'.repeat(64),
  evaluator_rubric_sha256: '2'.repeat(64),
  evaluation_bundle_sha256: 'f'.repeat(64),
  reference_sha256: '9'.repeat(64),
  call_sequence_ok: true,
  unmeasured_calls: 0,
  conservative_retention: 0.9,
  missing: 1,
  skipped: 0,
  agreement: 1,
  structural_violations: 0,
  scenario_count: 50,
  p0_count: 10,
  analyst_score: 95,
  ...overrides,
})

describe('analyst score rubric v1', () => {
  it('scores the exact 50/20/15/15 point allocation', async () => {
    const { scoreAnalyst } = await loadSubject()
    const result = scoreAnalyst({
      conservative_retention: 1,
      populated_canonical_layers: 10,
      valid_source_families: 6,
      final_contract_ok: true,
      binding_ok: true,
      audit_closure_ok: true,
      journey_ok: true,
      receipts_complete: true,
    })

    expect(result.components).toEqual({
      conservative_semantic_retention: 50,
      canonical_breadth: 20,
      source_traceability: 15,
      quality_and_auditability: 15,
    })
    expect(result.total).toBe(100)
  })

  it('does not award quality subpoints for failed predicates', async () => {
    const { scoreAnalyst } = await loadSubject()
    const result = scoreAnalyst({
      conservative_retention: 0.5,
      populated_canonical_layers: 5,
      valid_source_families: 3,
      final_contract_ok: false,
      binding_ok: true,
      audit_closure_ok: false,
      journey_ok: true,
      receipts_complete: false,
    })
    expect(result.total).toBe(25 + 10 + 7.5 + 6)
  })
})

describe('cohort gate', () => {
  it('passes only a complete three-repeat cohort and selects the lowest passing profile', async () => {
    const { scoreCohort } = await loadSubject()
    const result = scoreCohort(['r1', 'r2', 'r3'].map((id) => perfectRun(id)))
    expect(result).toMatchObject({ verdict: 'pass', selected_profile: 'static-s4', next_profile: null })
    expect(result.metrics.conservative_retention.median).toBe(0.9)
  })

  it('halts for reference adjudication before profile escalation', async () => {
    const { scoreCohort } = await loadSubject()
    const result = scoreCohort([
      perfectRun('r1'), perfectRun('r2', { agreement: 0.79 }), perfectRun('r3'),
    ])
    expect(result).toMatchObject({ verdict: 'halt', next_profile: null })
    expect(result.failure_classes).toContain('reference_uncertainty')
  })

  it('advances S4 to S5 on quality failure but never invents S7', async () => {
    const { scoreCohort } = await loadSubject()
    const failedS4 = ['r1', 'r2', 'r3'].map((id) => perfectRun(id, { conservative_retention: 0.84, analyst_score: 89 }))
    expect(scoreCohort(failedS4)).toMatchObject({ verdict: 'fail', next_profile: 'static-s5' })
    const failedS6 = failedS4.map((run) => ({ ...run, profile_id: 'static-s6' }))
    expect(scoreCohort(failedS6)).toMatchObject({ verdict: 'fail', next_profile: null, terminal: true })
  })

  it('halts contract failures before all quality decisions', async () => {
    const { scoreCohort } = await loadSubject()
    const result = scoreCohort([
      perfectRun('r1'), perfectRun('r2', { unmeasured_calls: 1 }), perfectRun('r3'),
    ])
    expect(result).toMatchObject({ verdict: 'halt', next_profile: null })
    expect(result.failure_classes).toContain('contract_or_harness')
  })

  it('rejects duplicate trial IDs and cohort identity drift', async () => {
    const { scoreCohort } = await loadSubject()
    const duplicate = [perfectRun('r1'), perfectRun('r1'), perfectRun('r3')]
    expect(scoreCohort(duplicate).violations).toContain('duplicate trial IDs')
    const drifted = [perfectRun('r1'), perfectRun('r2', { cohort_generation: 2 }), perfectRun('r3')]
    expect(scoreCohort(drifted).violations).toContain('cohort_generation identity mismatch')
  })

  it('classifies a pinned reference mismatch as reference uncertainty without adding calls', async () => {
    const { scoreCohort } = await loadSubject()
    const result = scoreCohort([perfectRun('r1'), perfectRun('r2', { reference_sha256: '8'.repeat(64) }), perfectRun('r3')])
    expect(result).toMatchObject({ verdict: 'halt', next_profile: null })
    expect(result.failure_classes).toEqual(['reference_uncertainty'])
  })
})
