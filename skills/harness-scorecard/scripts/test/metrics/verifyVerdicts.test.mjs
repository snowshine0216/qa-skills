// SPEC defect-verify-verdicts V1.5: not-testable is out of the AI's scope; a pass the owner has not closed yet is
// pending, and one the owner moved back is a miss. Pure.
import { describe, expect, it } from 'vitest'
import { SKILL_METRICS } from '../../lib/metrics/skills.mjs'
import { allSources } from './fixtures.mjs'

const ctx = { sources: allSources('jira'), asOf: '2026-11-18', includeUnits: true }
const source = { kind: 'jira-issue', ref: 'jira:x', hash: null, readAt: '2026-11-18T00:00:00Z' }
const row = (lane, key, date, facts) => ({ id: `${lane}:${key}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null })
const verify = (key, facts, date = '2026-11-12') => row('verify', key, date, { label: null, labelName: null, labelAt: null, labelDateBasis: null, reopened: false, eligible: false, featureKeys: [], ...facts })
const defect = (key, status, statusCategory) => row('defect', key, '2026-10-01', { status, statusCategory })
const pass = (key, extra = {}) => verify(key, { label: 'pass', labelName: 'ai-verify-pass', labelAt: '2026-10-01T00:00:00.000Z', labelDateBasis: 'changelog', ...extra }, '2026-10-01')

const rows = [
  verify('BCIN-1', { label: 'block', labelName: 'ai-verify-blocked', labelAt: '2026-11-12T03:00:00.000Z', labelDateBasis: 'changelog' }),
  verify('BCIN-3', { label: 'fail', labelName: 'ai-verify-failed', labelAt: '2026-11-10T10:00:00.000Z', labelDateBasis: 'changelog' }),
  verify('BCIN-7', { label: 'not-testable', labelName: 'ai-verify-not-testable', labelAt: '2026-11-11T00:00:00.000Z', labelDateBasis: 'changelog', eligible: true }),
  pass('BCIN-2'), pass('BCIN-8'), pass('BCIN-9'), pass('BCIN-10'), pass('BCIN-11', { reopened: true }),
  defect('BCIN-2', 'Done', 'done'), defect('BCIN-8', 'Ready For Validation', 'indeterminate'), defect('BCIN-9', 'In Progress', 'indeterminate'),
  defect('BCIN-11', 'Ready For Validation', 'indeterminate'),
]
const result = (metric) => SKILL_METRICS[metric](rows, ctx)
const units = (metric) => Object.fromEntries(result(metric).units.map((u) => [u.rowId.slice('verify:'.length), [u.hit, u.reason?.text ?? null]]))

describe('verify.decided and verify.fallback', () => {
  it('leave not-testable out of their population', () => {
    expect(Object.keys(units('verify.decided')).sort()).toEqual(['BCIN-1', 'BCIN-10', 'BCIN-11', 'BCIN-2', 'BCIN-3', 'BCIN-8', 'BCIN-9'])
    expect(units('verify.fallback')).not.toHaveProperty('BCIN-7')
  })
})

describe('verify.not-testable', () => {
  it('= not-testable ÷ every verify label, each unit with its reason', () => {
    const r = result('verify.not-testable')
    expect([r.k, r.n]).toEqual([1, 8])
    expect(units('verify.not-testable')['BCIN-7']).toEqual([true, 'ai-verify-not-testable on 2026-11-11: the AI cannot test it'])
    expect(units('verify.not-testable')['BCIN-1']).toEqual([false, 'ai-verify-blocked on 2026-11-12: the AI handed it to a person'])
  })
})

describe('verify.precision with the owner settle', () => {
  it('awaiting-owner is pending, owner-rejected is a miss, a closed pass keeps the 30-day rule', () => {
    const u = units('verify.precision')
    expect(u['BCIN-8']).toEqual([null, 'ai-verify-pass on 2026-10-01 · still Ready For Validation: awaiting its owner'])
    expect(u['BCIN-9']).toEqual([false, 'ai-verify-pass on 2026-10-01 · the owner moved it to In Progress'])
    expect(u['BCIN-2']).toEqual([true, 'ai-verify-pass on 2026-10-01 · not reopened in 30 days'])
    expect(u['BCIN-10']).toEqual([true, 'ai-verify-pass on 2026-10-01 · not reopened in 30 days'])
  })

  it('a reopened pass is a miss before any owner settle', () => {
    expect(units('verify.precision')['BCIN-11']).toEqual([false, 'ai-verify-pass on 2026-10-01 · reopened within 30 days'])
  })
})

describe('verify.coverage', () => {
  it('still counts a not-testable label as covered', () => {
    expect(units('verify.coverage')['BCIN-7'][0]).toBe(true)
  })
})
