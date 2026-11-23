// fix.success units say why (SPEC-areview-metric-fixes ask 5): the Why of each fix unit, built from
// facts.outcome, facts.outcomeWhy (settle/fixOutcome.mjs) and the run's own reason.
import { describe, expect, it } from 'vitest'
import { FIX_METRICS, fixOutcomeReason } from '../../lib/metrics/fix.mjs'
import { allSources, fix } from './fixtures.mjs'

const row = (facts) => fix('A_01', { origin: 'direct', mergedAt: '2026-10-20', ...facts })
const text = (facts) => fixOutcomeReason(row(facts))?.text ?? null
const why = (code, date = null) => ({ outcomeWhy: { code, date } })

describe('fixOutcomeReason: with outcomeWhy', () => {
  it('names a failure again with its day and the merge day', () => {
    expect(fixOutcomeReason(row({ outcome: 'refailed', ...why('failed-again', '2026-10-22') })))
      .toEqual({ code: 'failed-again', text: 'failed again on 2026-10-22 (TC failed within 14 days of the merge on 2026-10-20)' })
  })
  it('names a repeat fix, a revert and a second merged PR', () => {
    expect(text({ outcome: 'refailed', ...why('repeat-fix', '2026-10-25') })).toBe('repeat fix on 2026-10-25 within 14 days of the merge on 2026-10-20')
    expect(text({ outcome: 'refailed', ...why('reverted') })).toBe('PR reverted')
    expect(text({ outcome: 'refailed', ...why('second-pr', '2026-10-24') })).toBe('a second PR was merged for this TC on 2026-10-24')
  })
  it('names how a fix was abandoned', () => {
    expect(text({ outcome: 'abandoned', mergedAt: null, ...why('closed-unmerged', '2026-10-05') })).toBe('PR closed without merge on 2026-10-05')
    expect(text({ outcome: 'abandoned', mergedAt: null, disposition: 'failed', reason: 'locator gone', ...why('stopped-without-code') })).toBe('stopped without code: locator gone')
    expect(text({ outcome: 'abandoned', mergedAt: null, disposition: 'no-code', ...why('stopped-without-code') })).toBe('stopped without code: no-code')
    expect(text({ outcome: 'abandoned', mergedAt: null, pr: null, ...why('stalled', '2026-10-01') })).toBe('no PR and no activity for 14 days since 2026-10-01')
    expect(text({ outcome: 'abandoned', mergedAt: null, pr: 'o/r#3', ...why('stalled', '2026-10-01') })).toBe('draft PR idle 14 days since 2026-10-01')
  })
  it('names a pending fix: in the window or still open', () => {
    expect(text({ outcome: 'pending-window', ...why('merged-window', '2026-11-03') })).toBe('merged 2026-10-20; 14-day window ends 2026-11-03')
    expect(text({ outcome: 'open', mergedAt: null, ...why('open', '2026-11-20') })).toBe('in progress, last activity 2026-11-20')
  })
  it('names a green fix by its merge day, with code green', () => {
    expect(fixOutcomeReason(row({ outcome: 'green' }))).toEqual({ code: 'green', text: 'stayed green 14 days after the merge on 2026-10-20' })
  })
})

describe('fixOutcomeReason: an old row without outcomeWhy', () => {
  it('still gives a sensible text without dates it does not have', () => {
    expect(text({ outcome: 'refailed', mergedAt: null })).toBe('failed again within 14 days of the merge')
    expect(text({ outcome: 'abandoned', mergedAt: null, prState: 'CLOSED' })).toBe('PR closed without merge')
    expect(text({ outcome: 'abandoned', mergedAt: null, disposition: 'no-code' })).toBe('stopped without code: no-code')
    expect(text({ outcome: 'abandoned', mergedAt: null, stalled: true })).toBe('no PR and no activity for 14 days')
    expect(text({ outcome: 'pending-window', mergedAt: null })).toBe('merged; in the 14-day window')
    expect(text({ outcome: 'open', mergedAt: null })).toBe('in progress')
    expect(text({ outcome: 'green', mergedAt: null })).toBe('stayed green 14 days after the merge')
  })
  it('gives no reason for an outcome it does not know', () => {
    expect(fixOutcomeReason(row({ outcome: 'proposal-only' }))).toBeNull()
  })
})

describe('fix.success units carry the reason', () => {
  it('each counted unit has the outcome reason', () => {
    const ctx = { sources: allSources('github', 'qa-wdio-fix-jobs', 'areview-fix'), includeUnits: true }
    const rows = [row({ outcome: 'green' }), { ...row({ outcome: 'refailed', ...why('reverted') }), id: 'fix:direct:B' }]
    const result = FIX_METRICS['fix.success'](rows, ctx)
    expect(result.units.map((u) => u.reason)).toEqual([
      { code: 'green', text: 'stayed green 14 days after the merge on 2026-10-20' }, { code: 'reverted', text: 'PR reverted' },
    ])
  })
})
