// Every RTT verify unit says why it is in its group (SPEC-unit-details §2.1). Pure.
import { describe, expect, it } from 'vitest'
import { SKILL_METRICS } from '../../lib/metrics/skills.mjs'
import { allSources } from './fixtures.mjs'

const ctx = { sources: allSources('jira'), asOf: '2026-11-18', includeUnits: true }
const source = { kind: 'jira-issue', ref: 'jira:x', hash: null, readAt: '2026-11-18T00:00:00Z' }
const verify = (key, facts, date = '2026-11-12') => ({
  id: `verify:${key}`, lane: 'verify', date, project: key.split('-')[0], view: null, job: null, model: null, source,
  facts: { label: null, labelName: null, labelAt: null, labelDateBasis: null, reopened: false, eligible: false, featureKeys: [], ...facts },
  corrections: [], verdictOverride: null,
})
const rows = [
  verify('BCIN-1', { label: 'block', labelName: 'ai-verify-blocked', labelAt: '2026-11-12T03:00:00.000-0500', labelDateBasis: 'changelog', eligible: true, featureKeys: ['BCIN-100'] }),
  verify('BCIN-2', { label: 'pass', labelName: 'ai-verify-pass', labelAt: '2026-10-01T03:00:00.000-0500', labelDateBasis: 'changelog', eligible: true }, '2026-10-01'),
  verify('BCIN-3', { label: 'fail', labelName: 'ai-verify-failed', labelAt: '2026-11-10T10:00:00.000Z', labelDateBasis: 'resolutiondate' }),
  verify('BCIN-4', { eligible: true, featureKeys: ['BCIN-100', 'BCIN-200'] }),
  verify('BCIN-5', { label: 'pass', labelName: 'ai-verify-pass', labelAt: '2026-11-15T00:00:00.000Z', labelDateBasis: 'changelog' }, '2026-11-15'),
  verify('BCIN-6', { label: 'pass', labelName: 'ai-fix-confirmation', labelAt: '2026-10-02T00:00:00.000Z', labelDateBasis: 'changelog', reopened: true }, '2026-10-02'),
]
const reasons = (metric) => Object.fromEntries(SKILL_METRICS[metric](rows, ctx).units.map((u) => [u.rowId.slice('verify:'.length), u.reason?.text ?? null]))

describe('verify.fallback reasons', () => {
  it('a block was handed to a person; a pass or a fail was decided by the AI', () => {
    expect(reasons('verify.fallback')).toEqual({
      'BCIN-1': 'ai-verify-blocked on 2026-11-12: the AI handed it to a person',
      'BCIN-2': 'ai-verify-pass on 2026-10-01: decided by the AI (pass)',
      'BCIN-3': 'ai-verify-failed on 2026-11-10 (resolution date; no label date in the changelog): decided by the AI (still reproduces)',
      'BCIN-5': 'ai-verify-pass on 2026-11-15: decided by the AI (pass)',
      'BCIN-6': 'ai-fix-confirmation on 2026-10-02: decided by the AI (pass)',
    })
  })
})

describe('verify.decided reasons', () => {
  it('mirror verify.fallback', () => {
    expect(reasons('verify.decided')['BCIN-1']).toBe('ai-verify-blocked on 2026-11-12: the AI handed it to a person')
  })
})

describe('verify.precision reasons', () => {
  it('held, reopened, or the 30-day window is still open', () => {
    expect(reasons('verify.precision')).toEqual({
      'BCIN-2': 'ai-verify-pass on 2026-10-01 · not reopened in 30 days',
      'BCIN-5': 'ai-verify-pass on 2026-11-15 · 30-day window still open (3 days so far)',
      'BCIN-6': 'ai-fix-confirmation on 2026-10-02 · reopened within 30 days',
    })
  })
})

describe('verify.coverage reasons', () => {
  it('says why the defect is eligible and whether a verify label is on it', () => {
    expect(reasons('verify.coverage')).toEqual({
      'BCIN-1': 'resolved Done on a feature you QA-own (BCIN-100) · ai-verify-blocked on 2026-11-12',
      'BCIN-2': 'resolved Done, you are its QA owner · ai-verify-pass on 2026-10-01',
      'BCIN-4': 'resolved Done on a feature you QA-own (BCIN-100, BCIN-200) · no AI verify label',
    })
  })
})
