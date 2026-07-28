// Pure seams of commitResultProjection.mjs — the phase that folds canonical error codes and
// coverage-contract v2 check results into a unit's result.json.
//
// Both functions here were expressions buried inside commitUnitLocked and were only ever
// exercised through a full commit against a real run directory. applyCanonicalErrors in
// particular replaced a redundant `errorsChanged` pre-check, and the reason that pre-check
// was redundant — a spread with an equal value stringifies identically, key order and all —
// is a property nothing asserted before this file.
import { describe, it, expect } from 'vitest'
import { describeCoercedCodes, applyCanonicalErrors } from '../../lib/unit-commit/commitResultProjection.mjs'

describe('describeCoercedCodes — only codes coerced on THIS pass', () => {
  it('summarizes a code coerced now (raw code still differs from canonical)', () => {
    const raw = [{ code: 'BLOCKED_BY_STEP_3' }]
    const canonical = [{ code: 'OTHER', original_code: 'BLOCKED_BY_STEP_3' }]
    expect(describeCoercedCodes(raw, canonical)).toBe('BLOCKED_BY_STEP_3→OTHER')
  })

  it('returns null on a RE-COMMIT: original_code persists on disk, so it cannot be the trigger', () => {
    // What the file looks like after the first commit already coerced it — the raw code IS
    // the canonical one now. Triggering on `original_code !== undefined` alone would re-warn
    // on every subsequent commit of the same unit.
    const raw = [{ code: 'OTHER', original_code: 'BLOCKED_BY_STEP_3' }]
    const canonical = [{ code: 'OTHER', original_code: 'BLOCKED_BY_STEP_3' }]
    expect(describeCoercedCodes(raw, canonical)).toBeNull()
  })

  it('returns null when every code was already canonical (no original_code at all)', () => {
    const raw = [{ code: 'PRODUCT_GAP' }]
    expect(describeCoercedCodes(raw, [{ code: 'PRODUCT_GAP' }])).toBeNull()
  })

  it('joins several coercions in index order', () => {
    const raw = [{ code: 'WEIRD_ONE' }, { code: 'PRODUCT_GAP' }, { code: 'WEIRD_TWO' }]
    const canonical = [
      { code: 'OTHER', original_code: 'WEIRD_ONE' },
      { code: 'PRODUCT_GAP' },
      { code: 'OTHER', original_code: 'WEIRD_TWO' },
    ]
    expect(describeCoercedCodes(raw, canonical)).toBe('WEIRD_ONE→OTHER, WEIRD_TWO→OTHER')
  })

  it('reports only the newly-coerced entry when an already-coerced one sits beside it', () => {
    // Index alignment is load-bearing: normalizeErrors maps element-for-element, so entry i
    // of `canonical` must be compared against entry i of `raw` and no other.
    const raw = [{ code: 'OTHER', original_code: 'OLD_ONE' }, { code: 'FRESH_ONE' }]
    const canonical = [
      { code: 'OTHER', original_code: 'OLD_ONE' },
      { code: 'OTHER', original_code: 'FRESH_ONE' },
    ]
    expect(describeCoercedCodes(raw, canonical)).toBe('FRESH_ONE→OTHER')
  })

  it('returns null for an empty error list', () => {
    expect(describeCoercedCodes([], [])).toBeNull()
  })
})

describe('applyCanonicalErrors — unconditional spread, and why the removed pre-check was redundant', () => {
  it('adds errors:[] to a result that has no errors key, so the caller writes it back', () => {
    const result = { status: 'pass', steps_total: 4 }
    const projected = applyCanonicalErrors(result, [])
    expect(projected).toEqual({ status: 'pass', steps_total: 4, errors: [] })
    expect(JSON.stringify(projected)).not.toBe(JSON.stringify(result))
  })

  it('stringifies IDENTICALLY when the errors are already canonical — this is what makes the write self-gating', () => {
    // The pre-check this replaced compared JSON.stringify(result.errors) against the
    // canonical list before deciding to spread. Because the spread replaces a key IN PLACE,
    // an equal value round-trips to the same string and the caller's own
    // `JSON.stringify(projected) !== JSON.stringify(result)` write gate skips anyway.
    const errors = [{ code: 'PRODUCT_GAP', message: 'known gap' }]
    const result = { status: 'fail', errors, completed_at: '2026-05-04T00:01:00Z' }
    expect(JSON.stringify(applyCanonicalErrors(result, errors))).toBe(JSON.stringify(result))
  })

  it('preserves KEY ORDER when errors sits in the middle of the document', () => {
    // Spreading appends only keys that were absent. If `errors` moved to the end, an
    // otherwise-unchanged result would stringify differently and be rewritten on every
    // single commit — the exact churn the write gate exists to prevent.
    const errors = [{ code: 'OTHER' }]
    const result = { status: 'fail', errors, screenshots: [] }
    expect(Object.keys(applyCanonicalErrors(result, errors))).toEqual(['status', 'errors', 'screenshots'])
  })

  it('replaces a differing error list and leaves the source object unmutated', () => {
    const result = { status: 'fail', errors: [{ code: 'RAW' }] }
    const projected = applyCanonicalErrors(result, [{ code: 'OTHER', original_code: 'RAW' }])
    expect(projected.errors).toEqual([{ code: 'OTHER', original_code: 'RAW' }])
    expect(result.errors).toEqual([{ code: 'RAW' }])
  })
})
