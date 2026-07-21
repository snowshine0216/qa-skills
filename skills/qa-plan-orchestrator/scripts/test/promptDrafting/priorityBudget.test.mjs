import { describe, it, expect } from 'vitest'
import { computePriorityBudget, classifyBudgetBand, isDraftOverPriorityBudget } from '../../lib/promptDrafting/priorityBudget.mjs'

describe('computePriorityBudget', () => {
  it('computes the placeholder budget deterministically and records the formula', () => {
    const out = computePriorityBudget({ ledgerRows: 30, spineDimensionValues: 18 })
    expect(out.budget).toBe(48)
    expect(out.formula).toMatch(/ledgerRows \+ spineDimensionValues/)
  })
})

describe('classifyBudgetBand', () => {
  it('passes at/under budget, warns within 1.25x, fails above', () => {
    expect(classifyBudgetBand(48, 48)).toBe('pass')
    expect(classifyBudgetBand(60, 48)).toBe('warn')   // 60 <= 60 (1.25*48)
    expect(classifyBudgetBand(61, 48)).toBe('fail')   // > 60
  })
})

// Task 2.5b: spec §3 "the 9 lenses may emit at most advisory (non-blocking)
// findings once the [priority] budget is reached" — this is the pure gate
// consulted at the phase5a lens-audit call site, mirroring
// validateBudgetBandForPhase6's absent-vs-present handling so back-compat
// (no priority_budget -> blocking behaviour unchanged) is pinned in one place.
const draftWith = (n) => Array.from({ length: n }, (_, i) => `            * <P1> scenario ${i}`).join('\n')

describe('isDraftOverPriorityBudget', () => {
  it('absent priority_budget (undefined/null) -> false regardless of scenario count', () => {
    for (const n of [0, 1, 5, 1000]) {
      expect(isDraftOverPriorityBudget(draftWith(n), undefined)).toBe(false)
      expect(isDraftOverPriorityBudget(draftWith(n), null)).toBe(false)
    }
  })

  it('present but non-finite budget -> false', () => {
    expect(isDraftOverPriorityBudget(draftWith(5), { budget: Infinity })).toBe(false)
    expect(isDraftOverPriorityBudget(draftWith(5), {})).toBe(false)
  })

  it('present with a finite budget: false while under budget', () => {
    expect(isDraftOverPriorityBudget(draftWith(3), { budget: 4 })).toBe(false)
  })

  it('present with a finite budget: true at budget (>= boundary)', () => {
    expect(isDraftOverPriorityBudget(draftWith(4), { budget: 4 })).toBe(true)
  })

  it('present with a finite budget: true once over budget', () => {
    expect(isDraftOverPriorityBudget(draftWith(6), { budget: 4 })).toBe(true)
  })

  it('present with budget 0: true for any non-negative scenario count (waiver-equivalent)', () => {
    expect(isDraftOverPriorityBudget(draftWith(0), { budget: 0 })).toBe(true)
    expect(isDraftOverPriorityBudget(draftWith(3), { budget: 0 })).toBe(true)
  })
})
