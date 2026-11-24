import { describe, expect, it } from 'vitest'
import { firstEntries, statusTransitions } from '../../../lib/readers/delivery/transitions.mjs'
import { fixture } from './fakeJira.mjs'

const values = (...names) => names.flatMap((name) => fixture(name).values)

describe('statusTransitions: changelog values → status moves, oldest first', () => {
  it('keeps only status items, as { from, to, at } with ISO instants, across pages', () => {
    expect(statusTransitions(values('changelog-BCIN-6000-0', 'changelog-BCIN-6000-2'))).toEqual([
      { from: 'To Do', to: 'In Progress', at: '2026-09-01T02:00:00.000Z' },
      { from: 'In Progress', to: 'Ready For Validation', at: '2026-10-01T02:00:00.000Z' },
      { from: 'Ready For Validation', to: 'Validation In Progress', at: '2026-10-05T01:30:00.000Z' },
      { from: 'Validation In Progress', to: 'VALIDATED', at: '2026-10-20T10:00:00.000Z' },
    ])
  })

  it('sorts out-of-order pages by time', () => {
    const moves = statusTransitions(values('changelog-BCIN-6000-2', 'changelog-BCIN-6000-0'))
    expect(moves.map((t) => t.to)).toEqual(['In Progress', 'Ready For Validation', 'Validation In Progress', 'VALIDATED'])
  })

  it('an empty history is no moves; a malformed one is null', () => {
    expect(statusTransitions([])).toEqual([])
    expect(statusTransitions([{ created: 'not a date', items: [] }])).toBe(null)
    expect(statusTransitions({ nope: true })).toBe(null)
  })
})

describe('firstEntries: first entry instants, status names compared case-insensitively', () => {
  it('Validated counts as Done-or-Validated', () => {
    expect(firstEntries(statusTransitions(values('changelog-BCIN-6000-0', 'changelog-BCIN-6000-2')))).toEqual({
      firstInProgress: '2026-09-01T02:00:00.000Z',
      firstReadyForValidation: '2026-10-01T02:00:00.000Z',
      firstValidationInProgress: '2026-10-05T01:30:00.000Z',
      firstDoneOrValidated: '2026-10-20T10:00:00.000Z',
    })
  })

  it('takes the FIRST entry after a loop-back, and a missing stage is null', () => {
    expect(firstEntries(statusTransitions(values('changelog-BCIN-6386-0')))).toEqual({
      firstInProgress: '2026-08-01T14:00:00.000Z',
      firstReadyForValidation: null,
      firstValidationInProgress: '2026-08-10T14:00:00.000Z',
      firstDoneOrValidated: '2026-08-20T14:00:00.000Z',
    })
  })

  it('no transitions (unreadable changelog) → every entry null', () => {
    expect(firstEntries(null)).toEqual({ firstInProgress: null, firstReadyForValidation: null, firstValidationInProgress: null, firstDoneOrValidated: null })
  })
})
