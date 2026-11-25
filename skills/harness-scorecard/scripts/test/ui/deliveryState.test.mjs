// The Feature delivery release in the page state (SPEC-feature-delivery §6): kept in the URL, sent to
// the delivery API and the units panel, and a change sends the tables back to page 1. Pure.
import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, filterFromState, searchFromState, stateFromSearch, withPageReset } from '../../../ui/js/state.js'

const base = (patch) => ({ ...DEFAULT_STATE, ...patch })

describe('release in the page state', () => {
  it('round-trips through the URL and is absent by default', () => {
    expect(DEFAULT_STATE.release).toBe('')
    expect(searchFromState(base({ release: '26.12' }))).toBe('?release=26.12')
    expect(stateFromSearch('?release=26.12').release).toBe('26.12')
  })

  it('rides along in the filter only when chosen', () => {
    expect(filterFromState(base({ release: '26.12', range: 'all' }), '2026-11-24').filter).toEqual({ release: '26.12' })
    expect(filterFromState(base({ range: 'all' }), '2026-11-24').filter).toEqual({})
  })

  it('a release change resets the table pages', () => {
    expect(withPageReset(base({ tp: 'delivery-features:2' }), { release: '27.1' })).toEqual({ release: '27.1', tp: '' })
  })
})
