import { describe, expect, it } from 'vitest'
import { buildVerificationReport } from './writeWorkflowVerificationReport.mjs'

describe('workflow verification report', () => {
  it('requires all four stages and renders the ordered empty/import/new-run evidence', () => {
    const input = {
      stages: [1, 2, 3, 4].map(stage => ({ stage, status: 'merged', pull_request: `#${stage}`, commit: `commit-${stage}` })),
      empty: { state: 'absent', entry_count: 0 },
      imported: { policy: 'legacy-v1/non-xmind-policy', runs: Array.from({ length: 5 }) },
      evaluation: { run_id: 'eval-all-1', case_count: 33, mutation_count: 11, network_attempts: 0, stable_digest_match: true, result_digest: 'sha256:stable' },
      documentation: { valid: true, checked_contracts: 17 },
      accessibility: { valid: true, serious_or_critical: 0, narrow_overflow_px: 0 },
      manualArtifacts: ['hierarchical-backtest.png', 'manual-playwright-walkthrough/trace.trace'],
    }
    const report = buildVerificationReport(input)
    expect(report.valid).toBe(true)
    expect(report.markdown).toContain('Stage 4')
    expect(report.markdown).toContain('absent → 5 imported → eval-all-1')
    expect(report.markdown).toContain('33 cases · 11 mutations · 0 network attempts')
    expect(report.markdown).toContain('<mainRoot>/output/knowledge-corpus/eval-all-1')
    expect(report.markdown).not.toContain('undefined')
  })

  it('fails closed when the real evaluator or merge record is incomplete', () => {
    expect(() => buildVerificationReport({
      stages: [{ stage: 1, status: 'merged' }], empty: { state: 'empty' }, imported: { runs: [] },
      evaluation: { case_count: 32, mutation_count: 0, network_attempts: 1 },
      documentation: { valid: false }, accessibility: { valid: false }, manualArtifacts: [],
    })).toThrow(/FINAL_EVIDENCE_INCOMPLETE/)
  })
})
