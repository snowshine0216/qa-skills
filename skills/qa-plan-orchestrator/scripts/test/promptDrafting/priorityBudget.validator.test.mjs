import { describe, it, expect } from 'vitest'
import { validateBudgetBand, validateBudgetBandForPhase6 } from '../../lib/promptDrafting/priorityBudget.mjs'

const draftWith = (n) => Array.from({ length: n }, (_, i) => `            * <P1> scenario ${i}`).join('\n')

describe('validateBudgetBand', () => {
  it('passes at budget', () => {
    expect(validateBudgetBand(draftWith(3), 3)).toEqual({ ok: true, failures: [], warnings: [] })
  })
  it('warns (non-blocking) within 1.25x', () => {
    // 5 scenarios, budget 4 -> 5 <= 5 (1.25*4) -> warn
    const w = validateBudgetBand(draftWith(5), 4)
    expect(w.ok).toBe(true)
    expect(w.warnings.length).toBe(1)
  })
  it('fails above 1.25x (blocking)', () => {
    const r = validateBudgetBand(draftWith(6), 4) // > 5 -> fail
    expect(r.ok).toBe(false)
    expect(r.failures.length).toBe(1)
  })
  // Finding 1 (task-2.5-report round-1 review): the "absent priority_budget ->
  // no-op pass" back-compat guarantee lives in the phase6 wiring as
  // `Number(...) || Infinity`. Pin the pure half of that contract here: any
  // scenario count against an Infinity budget passes silently, no warnings.
  it('never fails or warns against an Infinity budget, for any scenario count', () => {
    for (const n of [0, 1, 5, 1000]) {
      expect(validateBudgetBand(draftWith(n), Infinity)).toEqual({ ok: true, failures: [], warnings: [] })
    }
  })
})

// Finding 2 (task-2.5-report round-1 review): budget === 0 is reachable
// (explicit-"none" ledger -> ledgerRows 0; spine resolver unbuilt ->
// spineDimensionValues 0) and must not be silently indistinguishable from
// "no priority_budget at all". validateBudgetBandForPhase6 is the wiring-level
// wrapper that keeps "absent -> silent pass" while making "present and zero"
// a visible, non-blocking waiver instead of a silent Infinity fallback.
describe('validateBudgetBandForPhase6', () => {
  it('absent priority_budget -> silent no-op pass, regardless of scenario count', () => {
    for (const n of [0, 1, 5, 1000]) {
      expect(validateBudgetBandForPhase6(draftWith(n), undefined)).toEqual({ ok: true, failures: [], warnings: [] })
      expect(validateBudgetBandForPhase6(draftWith(n), null)).toEqual({ ok: true, failures: [], warnings: [] })
    }
  })
  it('present priority_budget with budget 0 -> ok, with a visible waiver warning', () => {
    const result = validateBudgetBandForPhase6(draftWith(5), { budget: 0 })
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
    expect(result.warnings.length).toBe(1)
    expect(result.warnings[0]).toMatch(/budget computed as 0/)
    expect(result.warnings[0]).toMatch(/waived/)
    expect(result.warnings[0]).toMatch(/§8\.1/)
  })
  it('present priority_budget with a positive budget still enforces the tolerance band', () => {
    const passResult = validateBudgetBandForPhase6(draftWith(3), { budget: 3 })
    expect(passResult).toEqual({ ok: true, failures: [], warnings: [] })

    const failResult = validateBudgetBandForPhase6(draftWith(6), { budget: 4 })
    expect(failResult.ok).toBe(false)
    expect(failResult.failures.length).toBe(1)
  })
})
