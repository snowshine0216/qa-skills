import { describe, expect, it } from 'vitest'
import {
  checkInitialState,
  RECOVERY_REMOVE_ALL_FILTERS,
} from '../../lib/coverage-contract/initialStateCheck.mjs'

describe('checkInitialState', () => {
  it('is ok when observed prompt/filter chips match the required initial state', () => {
    expect(checkInitialState({
      observed: { viewFilterChips: ['Electronics'], promptAnswers: { Category: 'Cameras' } },
      required: { viewFilterChips: ['Electronics'], promptAnswers: { Category: 'Cameras' } },
    })).toEqual({ ok: true, recovery: null })
  })

  it('allows remove-all-filters only for leftover chips against an unfiltered saved-object oracle', () => {
    expect(checkInitialState({
      observed: { viewFilterChips: ['Electronics'] },
      required: { viewFilterChips: [] },
      requirement: 'fresh_instance',
      oracle: 'unfiltered_saved_object',
    })).toEqual({ ok: false, recovery: RECOVERY_REMOVE_ALL_FILTERS })
  })

  it('does not recover leftover chips when the consumer must see the producer view-filter', () => {
    expect(checkInitialState({
      observed: { viewFilterChips: ['Books'] },
      required: { viewFilterChips: ['Electronics'] },
      requirement: 'retained_live_instance',
    })).toEqual({ ok: false, recovery: null })
  })

  it('does not recover a stale Electronics chip when the oracle is a clean filter', () => {
    expect(checkInitialState({
      observed: { viewFilterChips: ['Electronics'] },
      required: { viewFilterChips: [] },
      requirement: 'fresh_instance',
      oracle: 'clean_filter',
    })).toEqual({ ok: false, recovery: null })
  })
})
