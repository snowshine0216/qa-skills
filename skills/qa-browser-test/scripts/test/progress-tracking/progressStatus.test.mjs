import { describe, expect, it } from 'vitest'
import { summarizeProgressStatuses } from '../../lib/progress-tracking/progressStatus.mjs'

const scenario = (status) => ({ id: `s-${status}`, status })

describe('summarizeProgressStatuses — status taxonomy', () => {
  it('maps pass → completed', () => {
    const summary = summarizeProgressStatuses([scenario('pass')])
    expect(summary.completed).toBe(1)
  })

  it('maps fail → failed', () => {
    const summary = summarizeProgressStatuses([scenario('fail')])
    expect(summary.failed).toBe(1)
  })

  it('maps degraded → failed', () => {
    const summary = summarizeProgressStatuses([scenario('degraded')])
    expect(summary.failed).toBe(1)
  })

  it('maps blocked → blocked', () => {
    const summary = summarizeProgressStatuses([scenario('blocked')])
    expect(summary.blocked).toBe(1)
  })

  it('maps skipped → skipped', () => {
    const summary = summarizeProgressStatuses([scenario('skipped')])
    expect(summary.skipped).toBe(1)
  })

  it('maps reference → skipped', () => {
    const summary = summarizeProgressStatuses([scenario('reference')])
    expect(summary.skipped).toBe(1)
  })

  it('maps no-result to its own explicit category', () => {
    const summary = summarizeProgressStatuses([scenario('no-result')])
    expect(summary.no_result).toBe(1)
    expect(summary.pending).toBe(0)
    expect(summary.blocked).toBe(0)
  })

  it('maps every other status (e.g. pending, in_progress, unknown) → pending', () => {
    for (const status of ['pending', 'in_progress', 'unknown', 'anything-else']) {
      const summary = summarizeProgressStatuses([scenario(status)])
      expect(summary.pending).toBe(1)
    }
  })

  it('every category key is present even at zero', () => {
    const summary = summarizeProgressStatuses([])
    expect(summary).toEqual({ total: 0, completed: 0, failed: 0, blocked: 0, no_result: 0, skipped: 0, pending: 0 })
  })

  // Array.prototype.reduce returns the initialValue UNCHANGED for an empty
  // array — if that initialValue is a shared module-level object, every
  // empty-input call returns the exact same reference, and a caller that
  // mutates one result corrupts every other empty-call result (shared
  // mutable state, forbidden by CLAUDE.md).
  it('returns a fresh object on every call, even for an empty scenarios array (no shared reference)', () => {
    const a = summarizeProgressStatuses([])
    const b = summarizeProgressStatuses([])
    expect(a).not.toBe(b)

    a.total = 999
    expect(b.total).toBe(0)
  })

  it('the six categories sum to total', () => {
    const scenarios = [
      scenario('pass'),
      scenario('fail'),
      scenario('degraded'),
      scenario('blocked'),
      scenario('skipped'),
      scenario('reference'),
      scenario('no-result'),
      scenario('pending'),
      scenario('in_progress'),
    ]
    const summary = summarizeProgressStatuses(scenarios)
    expect(summary.total).toBe(scenarios.length)
    expect(summary.completed + summary.failed + summary.blocked + summary.no_result + summary.skipped + summary.pending)
      .toBe(summary.total)
  })

  it('does not mutate the input scenarios array', () => {
    const scenarios = [scenario('pass'), scenario('fail')]
    const snapshot = JSON.parse(JSON.stringify(scenarios))
    summarizeProgressStatuses(scenarios)
    expect(scenarios).toEqual(snapshot)
  })
})
