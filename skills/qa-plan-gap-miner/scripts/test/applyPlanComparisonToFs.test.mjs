import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyPlanComparisonToFs } from '../lib/applyPlanComparisonToFs.mjs'

function tmp() { return mkdtempSync(join(tmpdir(), 'apc-')) }

describe('applyPlanComparisonToFs', () => {
  it('writes plan_vs_plan_report.md with rendered scenarios + counts', () => {
    const d = tmp()
    const findings = join(d, 'plan_comparison.json')
    writeFileSync(findings, JSON.stringify({
      plan_a_label: 'BCED-4819',
      plan_b_label: 'copy-group-plan',
      missing_scenarios: [
        { scenario_id: 's1', title: 'S1', section_in_reference: 'X', verdict: 'missing', description: 'd', recommended_test_steps: ['a'], feature_specificity: 'feature_specific' },
        { scenario_id: 's2', title: 'S2', section_in_reference: 'Y', verdict: 'partially_covered', if_partially_covered: { existing_coverage_in_plan_a: 'has X', what_is_missing: 'Y' }, description: 'd2', recommended_test_steps: ['b'], feature_specificity: 'potentially_generalizable', rationale_for_generalizability: 'r' },
      ],
      already_covered: [{ scenario_in_reference: 'AC', plan_a_section: 'PA', evidence_snippet: 'E' }],
      skipped_in_reference: [{ scenario_in_reference: 'SK', reason_to_skip: 'OOS' }],
    }))

    const res = applyPlanComparisonToFs({ findingsPath: findings, runDir: d, labelA: 'BCED-4819', labelB: 'copy-group-plan' })
    expect(existsSync(res.reportPath)).toBe(true)
    expect(res.counts).toEqual({ missing: 1, partially_covered: 1, already_covered: 1, skipped: 1 })

    const md = readFileSync(res.reportPath, 'utf8')
    expect(md).toContain('S1')
    expect(md).toContain('S2')
    expect(md).toContain('AC')
    expect(md).toContain('OOS')
    expect(md).toContain('Potentially generalizable')
  })

  it('sets exitCode=2 on malformed JSON and returns null', () => {
    const d = tmp()
    const findings = join(d, 'plan_comparison.json')
    writeFileSync(findings, '{not json')

    const origExit = process.exitCode
    process.exitCode = 0
    const res = applyPlanComparisonToFs({ findingsPath: findings, runDir: d, labelA: 'A', labelB: 'B' })
    expect(res).toBeNull()
    expect(process.exitCode).toBe(2)
    process.exitCode = origExit
  })
})
