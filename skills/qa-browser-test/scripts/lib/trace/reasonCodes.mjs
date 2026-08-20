// PURE: the trace's own reason codes — a closed enum, deliberately DISJOINT from
// the product defect taxonomy.
//
// Plan decision 10. defect-detection/errorCodes.mjs describes what the PRODUCT
// did: PRODUCT_GAP, UI_CONTROL_ABSENT, DEPENDENCY_BLOCKED. These describe what
// the PIPELINE did. Merging them makes "6 errors" unreadable — you cannot tell a
// crashed cleanup from a missing UI control — so nothing in scripts/lib/trace/
// imports that module, and a test asserts it.
//
// THE SHAPE IS LOAD-BEARING. lib/run-trace/errorAnalysis.mjs groups a failed step
// by its reason's LEADING TOKEN, matched with /^([a-z][a-z0-9_]*):\s/. A reason
// that does not lead with a code groups under `null` alongside every other
// uncoded reason in the run — which is the flattening the taxonomy exists to
// prevent. Hence lower_snake codes and a formatter that refuses anything else.

export const TRACE_REASON_CODES = Object.freeze([
  'session_close_failed',
  'session_list_failed',
  'state_save_failed',
  'inventory_sync_failed',
  'unit_dir_listing_failed',
  'unit_symlink_stat_failed',
  'usage_backfill_read_failed',
  'usage_backfill_write_failed',
])

const KNOWN = new Set(TRACE_REASON_CODES)

/**
 * Pure: `"<code>: <detail>"`.
 *
 * Throws on an unknown code, and on an empty detail. Both refusals are the same
 * refusal: a reason that errorAnalysis cannot group, or that names no cause, is
 * the silence this step removes reappearing one level up as a coded shrug. These
 * throw at the CALL SITE during development rather than degrading at runtime,
 * because every caller passes a literal from the enum above.
 */
export function reasonFor(code, detail) {
  if (!KNOWN.has(code)) {
    throw new Error(`UNKNOWN_TRACE_REASON_CODE: ${code} is not in TRACE_REASON_CODES (${TRACE_REASON_CODES.join(', ')})`)
  }
  const text = String(detail ?? '').trim()
  if (!text) throw new Error(`TRACE_REASON_WITHOUT_DETAIL: ${code} needs a non-empty detail saying what actually failed`)
  return `${code}: ${text}`
}
