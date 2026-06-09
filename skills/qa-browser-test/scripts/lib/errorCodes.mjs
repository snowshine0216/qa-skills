/**
 * Pure module: closed error-code enum and validation helpers.
 * No I/O, no side effects, fully immutable.
 */

/**
 * Closed enum of canonical error codes.
 * Frozen so accidental mutation throws in strict mode.
 */
export const ERROR_CODES = Object.freeze([
  'PRODUCT_GAP',
  'UI_CONTROL_ABSENT',
  'OPERATION_ABSENT',
  'TRANSIENT_ERROR',
  'DEPENDENCY_BLOCKED',
  'OTHER',
])

/**
 * Keyword-heuristic rules, checked in precedence order (most-specific first).
 * Each rule is [targetCode, regexToTest].
 * The first match wins.
 *
 * Precedence (documented):
 *   1. TRANSIENT_ERROR   — transient infra issues (TRANSIENT, UPSTREAM, TIMEOUT, HEALTHY, ENVOY, ISTIO, 500)
 *   2. DEPENDENCY_BLOCKED — scenario/step dependencies (BLOCKED, DEPENDENC, PRECONDITION, STEP-token)
 *   3. OPERATION_ABSENT   — missing operations/menus (MOVE_TO, COPY, OPERATION, UNAVAILABLE, NO_GROUP, ABSENT_ON)
 *   4. UI_CONTROL_ABSENT  — missing UI widgets (CONTROL, WIDGET, UI_, FORMAT_UI)
 *   5. PRODUCT_GAP        — known product gaps (GAP, PRODUCT, ABSENT)
 *   6. OTHER              — fallback sentinel
 */
const HEURISTIC_RULES = Object.freeze([
  ['TRANSIENT_ERROR',    /TRANSIENT|UPSTREAM|TIMEOUT|HEALTHY|ENVOY|ISTIO|500/],
  // STEP is anchored to a token boundary (start or after `_`, ending in `_`, a digit, or
  // end-of-string) so TIMESTEP_ERROR does not over-match into DEPENDENCY_BLOCKED while
  // STEP_FAILED / BLOCKED_BY_STEP_3 / BLOCKED_BY_STEP3 still do.
  ['DEPENDENCY_BLOCKED', /BLOCKED|DEPENDENC|PRECONDITION|(?:^|_)STEP(?:_|\d|$)/],
  ['OPERATION_ABSENT',   /MOVE_TO|COPY|OPERATION|UNAVAILABLE|NO_GROUP|ABSENT_ON/],
  ['UI_CONTROL_ABSENT',  /CONTROL|WIDGET|UI_|FORMAT_UI/],
  ['PRODUCT_GAP',        /GAP|PRODUCT|ABSENT/],
])

/**
 * Validate (and if needed coerce) a raw error code against the closed enum.
 *
 * 1. Non-string or null/undefined → OTHER, coerced: true, original: null
 * 2. After trim + uppercase → exact enum member → coerced: false, original preserved
 * 3. Otherwise → first matching heuristic rule → coerced: true, original preserved
 * 4. No match → OTHER, coerced: true
 *
 * @param {*} rawCode
 * @returns {{ code: string, coerced: boolean, original: * }}
 */
export function validateErrorCode(rawCode) {
  if (rawCode === null || rawCode === undefined || typeof rawCode !== 'string') {
    return { code: 'OTHER', coerced: true, original: null }
  }

  const normalized = rawCode.trim().toUpperCase()

  if (normalized === '') {
    return { code: 'OTHER', coerced: true, original: rawCode }
  }

  if (ERROR_CODES.includes(normalized)) {
    return { code: normalized, coerced: false, original: rawCode }
  }

  const matched = HEURISTIC_RULES.find(([, regex]) => regex.test(normalized))
  const code = matched ? matched[0] : 'OTHER'
  return { code, coerced: true, original: rawCode }
}

/**
 * Normalize an errors[] array so every entry has a canonical code.
 * Pure and immutable — returns a new array, never mutates input.
 *
 * For each error:
 * - `code` is replaced with the canonical enum value.
 * - `original_code` is added when the code was coerced (so nothing is lost).
 * - `detail` is populated from the original_code (or message when original_code is
 *   null/empty) only when `detail` is absent — preserving gap specifics in a
 *   human-readable field rather than in the normalized code.
 *
 * @param {Array|null|undefined} errors
 * @returns {Array}
 */
export function normalizeErrors(errors) {
  if (!Array.isArray(errors)) return []
  return errors.map(err => normalizeError(err))
}

function normalizeError(err) {
  if (err === null || typeof err !== 'object') {
    return { code: 'OTHER', original_code: null, detail: '', message: '' }
  }

  const { code: canonicalCode, coerced, original } = validateErrorCode(err.code)

  if (!coerced) {
    return { ...err, code: canonicalCode }
  }

  const detailFallback = (original !== null && original !== '' && original !== undefined)
    ? String(original)
    : (err.message ?? '')

  const detail = (err.detail !== undefined && err.detail !== null)
    ? err.detail
    : detailFallback

  return {
    ...err,
    code: canonicalCode,
    original_code: original,
    detail,
  }
}
