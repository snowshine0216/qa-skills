// Task 7 (docs/2026-07-17-capability-evidence-acquisition/plan.md):
// eval:capability-article is RED on purpose (2 of its 8 gates fail against a
// fixed, hand-authored fact manifest — see baseline.json's own header
// comment for the exact numbers). Exit code alone cannot tell a reviewer
// "the SAME known authorship debt" from "the debt just got worse", because
// the suite was already exit-1 either way. diffBaseline is the pure
// comparator that closes that gap: given the CURRENT gate table and a
// PINNED baseline snapshot, it reports which gates moved in the wrong
// direction — regardless of whether they were already failing.
//
// This is deliberately NOT qa-plan-v2/.fixture-baseline.json's schema (a
// source-hash staleness guard for fixture-GENERATING scripts) — see this
// suite's baseline.json header for why that pattern doesn't fit here: it
// detects when inputs drift, not when a scored VALUE gets worse.
import { describe, it, expect } from 'vitest'
import { diffBaseline, GATE_DIRECTIONS } from '../baselinePin.mjs'

const BASE_GATES = {
  fact_recall: { ok: true, value: 1, threshold: 1 },
  unsupported_confirmed: { ok: false, value: 18, threshold: 0 },
  misplaced_unconfirmed: { ok: false, value: 18, threshold: 0 },
  article_selection_precision: { ok: true, value: 1, threshold: 1 },
  article_selection_recall: { ok: true, value: 1, threshold: 1 },
  article_fixture_verdicts: { ok: true, value: 0, threshold: 0 },
  fuse_guard_roles: { ok: true, value: 0, threshold: 0 },
  provenance_spoof_rejected: { ok: true, value: 0, threshold: 0 },
}
const BASE_FACT_COUNTS = { total: 40, confirmed: 19, unconfirmed: 21, dimensions: 8 }

function baseline(overrides = {}) {
  return {
    schema_version: 1,
    gates: BASE_GATES,
    factCounts: BASE_FACT_COUNTS,
    ...overrides,
  }
}

describe('GATE_DIRECTIONS', () => {
  it('declares a direction for exactly the 8 gates this suite currently produces', () => {
    expect(Object.keys(GATE_DIRECTIONS).sort()).toEqual(Object.keys(BASE_GATES).sort())
  })

  it('every direction is either "max" (higher is better) or "min" (lower is better)', () => {
    expect(Object.values(GATE_DIRECTIONS).every((d) => d === 'max' || d === 'min')).toBe(true)
  })
})

describe('diffBaseline — unchanged shape', () => {
  it('an exact match to the baseline is ok, with no regressions and no improvements', () => {
    const result = diffBaseline({ currentGates: BASE_GATES, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.ok).toBe(true)
    expect(result.regressions).toEqual([])
    expect(result.improvements).toEqual([])
  })
})

describe('diffBaseline — a "min" gate (lower is better) getting WORSE', () => {
  it('18 -> 19 on unsupported_confirmed is a regression, even though both are already-failing', () => {
    const current = { ...BASE_GATES, unsupported_confirmed: { ok: false, value: 19, threshold: 0 } }
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.ok).toBe(false)
    expect(result.regressions).toHaveLength(1)
    expect(result.regressions[0]).toMatchObject({
      gate: 'unsupported_confirmed', kind: 'worsened', baselineValue: 18, currentValue: 19,
    })
  })

  it('18 -> 10 is an IMPROVEMENT, not a regression', () => {
    const current = { ...BASE_GATES, unsupported_confirmed: { ok: false, value: 10, threshold: 0 } }
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.ok).toBe(true)
    expect(result.regressions).toEqual([])
    expect(result.improvements).toHaveLength(1)
    expect(result.improvements[0]).toMatchObject({ gate: 'unsupported_confirmed', baselineValue: 18, currentValue: 10 })
  })

  it('18 -> 0 (fully fixed, gate now PASSES) is an improvement, never a regression', () => {
    const current = { ...BASE_GATES, unsupported_confirmed: { ok: true, value: 0, threshold: 0 } }
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.ok).toBe(true)
    expect(result.regressions).toEqual([])
  })
})

describe('diffBaseline — a "max" gate (higher is better) getting WORSE', () => {
  // The addendum's own priority call: "a silent PASS -> FAIL on
  // provenance_spoof_rejected would matter far more than 18 -> 19". This is
  // the exact case that pins.
  it('a currently-passing ratio/count gate flipping to FAIL is a regression', () => {
    const current = { ...BASE_GATES, provenance_spoof_rejected: { ok: false, value: 1, threshold: 0 } }
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.ok).toBe(false)
    expect(result.regressions).toHaveLength(1)
    expect(result.regressions[0]).toMatchObject({
      gate: 'provenance_spoof_rejected', kind: 'worsened', baselineValue: 0, currentValue: 1,
    })
  })

  it('a ratio gate dropping below its pinned value (1.0 -> 0.9) is a regression', () => {
    const current = { ...BASE_GATES, fact_recall: { ok: false, value: 0.9, threshold: 1 } }
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.regressions).toHaveLength(1)
    expect(result.regressions[0]).toMatchObject({ gate: 'fact_recall', kind: 'worsened', baselineValue: 1, currentValue: 0.9 })
  })
})

// Round 2, Minor 1: baseline.json pins each gate's `ok` alongside its
// `value`, which creates a reasonable impression that a verdict flip is
// guarded. It was not — only `value` was ever compared, so a THRESHOLD
// loosening (18 now "passes" without a single value moving) produced
// "0 regression(s)" AND a green overall run. That is the exact
// cannot-fail-by-construction class this plan keeps bouncing work over,
// sitting inside the very module built to prevent silent worsening.
//
// The rule: `ok` flipping is only ever EXPLAINED by `value` moving. An `ok`
// flip with a STATIC value means the goalposts moved (a threshold edit, or a
// scorer's verdict logic changing), never that the article got better or
// worse — so it is flagged in BOTH directions, exactly like factCounts drift
// is. A flip that IS explained by a value change is already covered by
// worsened/improved and must not be double-reported.
describe('diffBaseline — an `ok` verdict flip with a STATIC value (the goalposts moved)', () => {
  it('ok:false -> true with the value unchanged (a threshold loosened so 18 now "passes") is a REGRESSION, not a silent pass', () => {
    // The most likely way this RED gets "fixed" wrongly: relax the
    // threshold rather than re-ground the article. Value is still 18.
    const current = { ...BASE_GATES, unsupported_confirmed: { ok: true, value: 18, threshold: 20 } }
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.ok).toBe(false)
    expect(result.regressions).toHaveLength(1)
    expect(result.regressions[0]).toMatchObject({
      gate: 'unsupported_confirmed', kind: 'ok-flipped-without-value-change', baselineValue: 18, currentValue: 18,
    })
  })

  it('ok:true -> false with the value unchanged (a threshold tightened) is also flagged — a pinned verdict may only change by deliberate re-capture', () => {
    const current = { ...BASE_GATES, provenance_spoof_rejected: { ok: false, value: 0, threshold: -1 } }
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.ok).toBe(false)
    expect(result.regressions[0]).toMatchObject({
      gate: 'provenance_spoof_rejected', kind: 'ok-flipped-without-value-change',
    })
  })

  it('an ok flip EXPLAINED by a value improvement (18 -> 0, now passing) is an improvement only — never double-reported as a goalpost move', () => {
    const current = { ...BASE_GATES, unsupported_confirmed: { ok: true, value: 0, threshold: 0 } }
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.ok).toBe(true)
    expect(result.regressions).toEqual([])
    expect(result.improvements).toHaveLength(1)
    expect(result.improvements[0]).toMatchObject({ gate: 'unsupported_confirmed', kind: 'improved' })
  })

  it('an ok flip EXPLAINED by a value regression is reported once, as the worsening', () => {
    const current = { ...BASE_GATES, provenance_spoof_rejected: { ok: false, value: 1, threshold: 0 } }
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.regressions).toHaveLength(1)
    expect(result.regressions[0].kind).toBe('worsened')
  })
})

describe('diffBaseline — schema drift (never silently ignored)', () => {
  it('a gate present in the current run but absent from the baseline is flagged, not silently skipped', () => {
    const current = { ...BASE_GATES, brand_new_gate: { ok: true, value: 0, threshold: 0 } }
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.ok).toBe(false)
    expect(result.regressions.some((r) => r.gate === 'brand_new_gate' && r.kind === 'missing-in-baseline')).toBe(true)
  })

  it('a gate present in the baseline but absent from the current run is flagged, not silently skipped', () => {
    const current = { ...BASE_GATES }
    delete current.fuse_guard_roles
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.ok).toBe(false)
    expect(result.regressions.some((r) => r.gate === 'fuse_guard_roles' && r.kind === 'missing-in-current')).toBe(true)
  })
})

describe('diffBaseline — fact-manifest drift', () => {
  it('a change in factCounts (the gate denominators) is flagged so it is never silently absorbed into a gate value change', () => {
    const result = diffBaseline({
      currentGates: BASE_GATES,
      currentFactCounts: { ...BASE_FACT_COUNTS, total: 41, unconfirmed: 22 },
      baseline: baseline(),
    })
    expect(result.ok).toBe(false)
    const drift = result.regressions.find((r) => r.kind === 'fact-counts-drifted')
    expect(drift).toBeTruthy()
    expect(drift.detail).toMatch(/total/)
    expect(drift.detail).toMatch(/unconfirmed/)
  })
})

describe('diffBaseline — multiple simultaneous regressions are ALL reported', () => {
  it('does not stop at the first regression it finds', () => {
    const current = {
      ...BASE_GATES,
      unsupported_confirmed: { ok: false, value: 19, threshold: 0 },
      provenance_spoof_rejected: { ok: false, value: 1, threshold: 0 },
    }
    const result = diffBaseline({ currentGates: current, currentFactCounts: BASE_FACT_COUNTS, baseline: baseline() })
    expect(result.regressions.map((r) => r.gate).sort()).toEqual(['provenance_spoof_rejected', 'unsupported_confirmed'])
  })
})
