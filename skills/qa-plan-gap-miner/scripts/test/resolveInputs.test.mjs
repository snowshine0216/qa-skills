// skills/qa-plan-gap-miner/scripts/test/resolveInputs.test.mjs
import { describe, it, expect } from 'vitest'
import { resolveInputs } from '../lib/resolveInputs.mjs'

describe('resolveInputs (AC-P0-1)', () => {
  it('returns the canonical paths object for a valid issue key', () => {
    const out = resolveInputs('BCDA-9155', '/repo')
    expect(out).toEqual({
      issueKey: 'BCDA-9155',
      planPath: '/repo/output/qa-plan-orchestrator/BCDA-9155/qa_plan_final.md',
      defectsPath: '/repo/output/defects-analysis/BCDA-9155/BCDA-9155_REPORT_FINAL.md',
      ledgerPath: '/repo/output/qa-plan-orchestrator/BCDA-9155/coverage_ledger_BCDA-9155.md',
      knowledgeDir: '/repo/knowledge/cross_functional',
      runDir: '/repo/output/qa-plan-gap-miner/BCDA-9155',
    })
  })

  it('throws on non-string issueKey', () => {
    expect(() => resolveInputs(null, '/repo')).toThrow(/issueKey/)
    expect(() => resolveInputs(42, '/repo')).toThrow(/issueKey/)
  })

  it('throws on non-string repoRoot', () => {
    expect(() => resolveInputs('BCDA-9155', null)).toThrow(/repoRoot/)
  })

  it('does not perform fs I/O (pure function)', () => {
    // call twice with weird input; no exceptions from fs
    const a = resolveInputs('XX-1', '/nonexistent/path/that/does/not/exist')
    const b = resolveInputs('XX-1', '/nonexistent/path/that/does/not/exist')
    expect(a).toEqual(b)
  })
})
