import { describe, it, expect } from 'vitest'
import { ERROR_CODES, validateErrorCode, normalizeErrors } from '../../lib/defect-detection/errorCodes.mjs'

// ---------------------------------------------------------------------------
// ERROR_CODES enum
// ---------------------------------------------------------------------------

describe('ERROR_CODES', () => {
  it('is a frozen array with the six canonical members', () => {
    expect(ERROR_CODES).toEqual([
      'PRODUCT_GAP',
      'UI_CONTROL_ABSENT',
      'OPERATION_ABSENT',
      'TRANSIENT_ERROR',
      'DEPENDENCY_BLOCKED',
      'OTHER',
    ])
    expect(Object.isFrozen(ERROR_CODES)).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// validateErrorCode — exact match (case-insensitive after uppercasing)
// ---------------------------------------------------------------------------

describe('validateErrorCode — exact match', () => {
  it('returns coerced:false for exact member PRODUCT_GAP', () => {
    const result = validateErrorCode('PRODUCT_GAP')
    expect(result).toEqual({ code: 'PRODUCT_GAP', coerced: false, original: 'PRODUCT_GAP' })
  })

  it('returns coerced:false for exact member UI_CONTROL_ABSENT', () => {
    const result = validateErrorCode('UI_CONTROL_ABSENT')
    expect(result).toEqual({ code: 'UI_CONTROL_ABSENT', coerced: false, original: 'UI_CONTROL_ABSENT' })
  })

  it('returns coerced:false for exact member OPERATION_ABSENT', () => {
    const result = validateErrorCode('OPERATION_ABSENT')
    expect(result).toEqual({ code: 'OPERATION_ABSENT', coerced: false, original: 'OPERATION_ABSENT' })
  })

  it('returns coerced:false for exact member TRANSIENT_ERROR', () => {
    const result = validateErrorCode('TRANSIENT_ERROR')
    expect(result).toEqual({ code: 'TRANSIENT_ERROR', coerced: false, original: 'TRANSIENT_ERROR' })
  })

  it('returns coerced:false for exact member DEPENDENCY_BLOCKED', () => {
    const result = validateErrorCode('DEPENDENCY_BLOCKED')
    expect(result).toEqual({ code: 'DEPENDENCY_BLOCKED', coerced: false, original: 'DEPENDENCY_BLOCKED' })
  })

  it('returns coerced:false for exact member OTHER', () => {
    const result = validateErrorCode('OTHER')
    expect(result).toEqual({ code: 'OTHER', coerced: false, original: 'OTHER' })
  })

  it('coerces lowercase + trims whitespace to exact match (coerced:false)', () => {
    // trim+uppercase → exact canonical match → coerced: false
    expect(validateErrorCode('  product_gap  ')).toEqual({ code: 'PRODUCT_GAP', coerced: false, original: '  product_gap  ' })
    expect(validateErrorCode('transient_error')).toEqual({ code: 'TRANSIENT_ERROR', coerced: false, original: 'transient_error' })
  })
})

// ---------------------------------------------------------------------------
// validateErrorCode — heuristic coercion precedence (most-specific first)
// ---------------------------------------------------------------------------

describe('validateErrorCode — heuristic coercion', () => {
  // TRANSIENT_ERROR keywords: TRANSIENT, UPSTREAM, TIMEOUT, HEALTHY, ENVOY, ISTIO, 500
  it('maps TIMEOUT keyword → TRANSIENT_ERROR', () => {
    expect(validateErrorCode('REQUEST_TIMEOUT')).toMatchObject({ code: 'TRANSIENT_ERROR', coerced: true, original: 'REQUEST_TIMEOUT' })
  })

  it('maps UPSTREAM keyword → TRANSIENT_ERROR', () => {
    expect(validateErrorCode('UPSTREAM_ERROR')).toMatchObject({ code: 'TRANSIENT_ERROR', coerced: true })
  })

  it('maps ISTIO keyword → TRANSIENT_ERROR', () => {
    expect(validateErrorCode('ISTIO_SIDECAR_FAIL')).toMatchObject({ code: 'TRANSIENT_ERROR', coerced: true })
  })

  it('maps 500 keyword → TRANSIENT_ERROR', () => {
    expect(validateErrorCode('HTTP_500_ERROR')).toMatchObject({ code: 'TRANSIENT_ERROR', coerced: true })
  })

  // DEPENDENCY_BLOCKED keywords: BLOCKED, DEPENDENC, PRECONDITION, STEP
  it('maps BLOCKED_BY_STEP_3 → DEPENDENCY_BLOCKED', () => {
    expect(validateErrorCode('BLOCKED_BY_STEP_3')).toMatchObject({ code: 'DEPENDENCY_BLOCKED', coerced: true, original: 'BLOCKED_BY_STEP_3' })
  })

  it('maps BLOCKED_BY_STEP3 (no underscore) → DEPENDENCY_BLOCKED', () => {
    expect(validateErrorCode('BLOCKED_BY_STEP3')).toMatchObject({ code: 'DEPENDENCY_BLOCKED', coerced: true, original: 'BLOCKED_BY_STEP3' })
  })

  it('maps PRECONDITION_NOT_MET → DEPENDENCY_BLOCKED', () => {
    expect(validateErrorCode('PRECONDITION_NOT_MET')).toMatchObject({ code: 'DEPENDENCY_BLOCKED', coerced: true })
  })

  it('maps DEPENDENCY_MISSING → DEPENDENCY_BLOCKED', () => {
    expect(validateErrorCode('DEPENDENCY_MISSING')).toMatchObject({ code: 'DEPENDENCY_BLOCKED', coerced: true })
  })

  it('maps STEP_FAILED → DEPENDENCY_BLOCKED', () => {
    expect(validateErrorCode('STEP_FAILED')).toMatchObject({ code: 'DEPENDENCY_BLOCKED', coerced: true })
  })

  it('does NOT let bare STEP substring over-match (TIMESTEP_ERROR → OTHER, not DEPENDENCY_BLOCKED)', () => {
    expect(validateErrorCode('TIMESTEP_ERROR')).toMatchObject({ code: 'OTHER', coerced: true })
  })

  it('STEP_TIMEOUT → TRANSIENT_ERROR (TIMEOUT wins at rule 1 over STEP at rule 2)', () => {
    expect(validateErrorCode('STEP_TIMEOUT')).toMatchObject({ code: 'TRANSIENT_ERROR', coerced: true })
  })

  // OPERATION_ABSENT keywords: MOVE_TO, COPY, OPERATION, UNAVAILABLE, NO_GROUP, ABSENT_ON
  it('maps MOVE_TO_ABSENT → OPERATION_ABSENT', () => {
    expect(validateErrorCode('MOVE_TO_ABSENT')).toMatchObject({ code: 'OPERATION_ABSENT', coerced: true, original: 'MOVE_TO_ABSENT' })
  })

  it('maps MOVE_TO_ABSENT_ON_GROUP → OPERATION_ABSENT', () => {
    expect(validateErrorCode('MOVE_TO_ABSENT_ON_GROUP')).toMatchObject({ code: 'OPERATION_ABSENT', coerced: true, original: 'MOVE_TO_ABSENT_ON_GROUP' })
  })

  it('maps PRODUCT_GAP_NO_GROUP_MOVE_TO → OPERATION_ABSENT (MOVE_TO beats PRODUCT_GAP here; but NO_GROUP matches first via OPERATION precedence)', () => {
    // NO_GROUP matches OPERATION_ABSENT; MOVE_TO also matches OPERATION_ABSENT; PRODUCT/GAP matches PRODUCT_GAP
    // Precedence: OPERATION_ABSENT is checked before PRODUCT_GAP → code = OPERATION_ABSENT
    expect(validateErrorCode('PRODUCT_GAP_NO_GROUP_MOVE_TO')).toMatchObject({ code: 'OPERATION_ABSENT', coerced: true, original: 'PRODUCT_GAP_NO_GROUP_MOVE_TO' })
  })

  it('maps COPY_UNAVAILABLE → OPERATION_ABSENT', () => {
    expect(validateErrorCode('COPY_UNAVAILABLE')).toMatchObject({ code: 'OPERATION_ABSENT', coerced: true })
  })

  it('maps ABSENT_ON_GRID → OPERATION_ABSENT', () => {
    expect(validateErrorCode('ABSENT_ON_GRID')).toMatchObject({ code: 'OPERATION_ABSENT', coerced: true })
  })

  // UI_CONTROL_ABSENT keywords: CONTROL, WIDGET, UI_, FORMAT_UI
  it('maps CONTROL_NOT_FOUND → UI_CONTROL_ABSENT', () => {
    expect(validateErrorCode('CONTROL_NOT_FOUND')).toMatchObject({ code: 'UI_CONTROL_ABSENT', coerced: true, original: 'CONTROL_NOT_FOUND' })
  })

  it('maps WIDGET_MISSING → UI_CONTROL_ABSENT', () => {
    expect(validateErrorCode('WIDGET_MISSING')).toMatchObject({ code: 'UI_CONTROL_ABSENT', coerced: true })
  })

  it('maps UI_BUTTON_NOT_VISIBLE → UI_CONTROL_ABSENT', () => {
    expect(validateErrorCode('UI_BUTTON_NOT_VISIBLE')).toMatchObject({ code: 'UI_CONTROL_ABSENT', coerced: true })
  })

  it('maps FORMAT_UI_MISMATCH → UI_CONTROL_ABSENT', () => {
    expect(validateErrorCode('FORMAT_UI_MISMATCH')).toMatchObject({ code: 'UI_CONTROL_ABSENT', coerced: true })
  })

  // PRODUCT_GAP keywords: GAP, PRODUCT, ABSENT
  it('maps GAP_IN_FEATURE → PRODUCT_GAP', () => {
    expect(validateErrorCode('GAP_IN_FEATURE')).toMatchObject({ code: 'PRODUCT_GAP', coerced: true })
  })

  it('maps PRODUCT_MISSING_FEATURE → PRODUCT_GAP', () => {
    expect(validateErrorCode('PRODUCT_MISSING_FEATURE')).toMatchObject({ code: 'PRODUCT_GAP', coerced: true })
  })

  it('maps ABSENT_FEATURE → PRODUCT_GAP', () => {
    // ABSENT matches PRODUCT_GAP (not OPERATION_ABSENT because ABSENT_ON is checked for operations, not bare ABSENT)
    expect(validateErrorCode('ABSENT_FEATURE')).toMatchObject({ code: 'PRODUCT_GAP', coerced: true })
  })

  // OTHER — no keyword matches
  it('maps completely unknown code → OTHER', () => {
    expect(validateErrorCode('SOME_WEIRD_CODE_XYZ')).toMatchObject({ code: 'OTHER', coerced: true, original: 'SOME_WEIRD_CODE_XYZ' })
  })

  it('maps empty string → OTHER with coerced:true', () => {
    expect(validateErrorCode('')).toMatchObject({ code: 'OTHER', coerced: true, original: '' })
  })
})

// ---------------------------------------------------------------------------
// validateErrorCode — edge cases (null / undefined / non-string)
// ---------------------------------------------------------------------------

describe('validateErrorCode — null / undefined / non-string', () => {
  it('returns OTHER with coerced:true and original:null for null input', () => {
    expect(validateErrorCode(null)).toEqual({ code: 'OTHER', coerced: true, original: null })
  })

  it('returns OTHER with coerced:true and original:null for undefined input', () => {
    expect(validateErrorCode(undefined)).toEqual({ code: 'OTHER', coerced: true, original: null })
  })

  it('returns OTHER with coerced:true for numeric input', () => {
    expect(validateErrorCode(42)).toMatchObject({ code: 'OTHER', coerced: true })
  })
})

// ---------------------------------------------------------------------------
// validateErrorCode — precedence: TRANSIENT beats BLOCKED/OPERATION/UI/PRODUCT
// ---------------------------------------------------------------------------

describe('validateErrorCode — precedence ordering (TRANSIENT highest)', () => {
  it('TRANSIENT beats BLOCKED in ambiguous code', () => {
    expect(validateErrorCode('TRANSIENT_BLOCKED')).toMatchObject({ code: 'TRANSIENT_ERROR' })
  })

  it('TRANSIENT beats PRODUCT in ambiguous code', () => {
    expect(validateErrorCode('TRANSIENT_PRODUCT_GAP')).toMatchObject({ code: 'TRANSIENT_ERROR' })
  })

  it('DEPENDENCY_BLOCKED beats OPERATION_ABSENT in ambiguous code', () => {
    expect(validateErrorCode('BLOCKED_MOVE_TO')).toMatchObject({ code: 'DEPENDENCY_BLOCKED' })
  })

  it('DEPENDENCY_BLOCKED beats PRODUCT_GAP in ambiguous code', () => {
    expect(validateErrorCode('BLOCKED_GAP')).toMatchObject({ code: 'DEPENDENCY_BLOCKED' })
  })

  it('OPERATION_ABSENT beats PRODUCT_GAP in ambiguous code', () => {
    expect(validateErrorCode('MOVE_TO_GAP')).toMatchObject({ code: 'OPERATION_ABSENT' })
  })

  it('UI_CONTROL_ABSENT beats PRODUCT_GAP in ambiguous code', () => {
    expect(validateErrorCode('CONTROL_GAP')).toMatchObject({ code: 'UI_CONTROL_ABSENT' })
  })
})

// ---------------------------------------------------------------------------
// normalizeErrors — immutability + field enrichment
// ---------------------------------------------------------------------------

describe('normalizeErrors', () => {
  it('returns a new array (does not mutate input)', () => {
    const input = [{ component: 'step-1', code: 'PRODUCT_GAP', message: 'x', captured_at: 't' }]
    const result = normalizeErrors(input)
    expect(result).not.toBe(input)
    expect(result[0]).not.toBe(input[0])
    expect(input[0].original_code).toBeUndefined()
  })

  it('preserves exact-match canonical codes without adding original_code', () => {
    const input = [{ code: 'PRODUCT_GAP', message: 'x', captured_at: 't' }]
    const result = normalizeErrors(input)
    expect(result[0].code).toBe('PRODUCT_GAP')
    expect(result[0].original_code).toBeUndefined()
  })

  it('replaces free-text code with canonical and adds original_code when coerced', () => {
    const input = [{ code: 'MOVE_TO_ABSENT', message: 'button missing', captured_at: 't' }]
    const result = normalizeErrors(input)
    expect(result[0].code).toBe('OPERATION_ABSENT')
    expect(result[0].original_code).toBe('MOVE_TO_ABSENT')
  })

  it('puts human detail in detail field when code is coerced and detail is absent', () => {
    const input = [{ code: 'MOVE_TO_ABSENT', message: 'move-to menu missing', captured_at: 't' }]
    const result = normalizeErrors(input)
    // detail should be set to the original_code when absent
    expect(result[0].detail).toBe('MOVE_TO_ABSENT')
  })

  it('does not overwrite an existing detail field', () => {
    const input = [{ code: 'MOVE_TO_ABSENT', message: 'x', detail: 'already set', captured_at: 't' }]
    const result = normalizeErrors(input)
    expect(result[0].detail).toBe('already set')
  })

  it('handles empty errors array', () => {
    expect(normalizeErrors([])).toEqual([])
  })

  it('handles null/undefined errors array by returning empty array', () => {
    expect(normalizeErrors(null)).toEqual([])
    expect(normalizeErrors(undefined)).toEqual([])
  })

  it('does not throw on null/non-object elements — returns OTHER sentinel for them', () => {
    const validErr = { code: 'PRODUCT_GAP', message: 'real', captured_at: 't' }
    let result
    expect(() => { result = normalizeErrors([null, validErr]) }).not.toThrow()
    expect(result).toHaveLength(2)
    expect(result[0]).toMatchObject({ code: 'OTHER', original_code: null })
    expect(result[1].code).toBe('PRODUCT_GAP')
  })

  it('does not throw on string/number elements — returns OTHER sentinel', () => {
    const result = normalizeErrors(['plain string', 42, undefined])
    expect(result).toHaveLength(3)
    expect(result.every(e => e.code === 'OTHER')).toBe(true)
  })

  it('handles error entries with null/empty code (coerces to OTHER)', () => {
    const input = [{ code: null, message: 'no code', captured_at: 't' }]
    const result = normalizeErrors(input)
    expect(result[0].code).toBe('OTHER')
    expect(result[0].original_code).toBeNull()
    expect(result[0].detail).toBe('no code')  // message used when original_code is null/empty
  })

  it('processes multiple errors, normalizing each independently', () => {
    const input = [
      { code: 'PRODUCT_GAP', message: 'a', captured_at: 't1' },
      { code: 'MOVE_TO_ABSENT', message: 'b', captured_at: 't2' },
      { code: 'BLOCKED_BY_STEP_3', message: 'c', captured_at: 't3' },
    ]
    const result = normalizeErrors(input)
    expect(result[0].code).toBe('PRODUCT_GAP')
    expect(result[0].original_code).toBeUndefined()
    expect(result[1].code).toBe('OPERATION_ABSENT')
    expect(result[1].original_code).toBe('MOVE_TO_ABSENT')
    expect(result[2].code).toBe('DEPENDENCY_BLOCKED')
    expect(result[2].original_code).toBe('BLOCKED_BY_STEP_3')
  })

  it('preserves all other error fields (component, message, screenshot, captured_at)', () => {
    const input = [{ code: 'PRODUCT_GAP', component: 'step-3', message: 'fail', screenshot: 'x.png', captured_at: '2026-01-01T00:00:00Z' }]
    const result = normalizeErrors(input)
    expect(result[0].component).toBe('step-3')
    expect(result[0].message).toBe('fail')
    expect(result[0].screenshot).toBe('x.png')
    expect(result[0].captured_at).toBe('2026-01-01T00:00:00Z')
  })
})
