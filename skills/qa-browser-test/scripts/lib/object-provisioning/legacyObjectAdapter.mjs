// Task 3 (checklist 2, fix A4) — the EXPLICIT legacy advisory adapter. C2.1
// (componentReadiness.mjs) made `entry.components[]` the only authoritative
// readiness signal; every cached legacy field (`created`, `status`, `location`,
// row/col counts, `partial_reason`, `errors[]`) is advisory-only. Old runs
// predate that schema and carry NO `components[]` at all. This module is the
// ONE place that reinterprets those old records as a component-aware VIEW —
// never silently, and never as anything more than an unverified advisory
// claim. It builds views only; no read path is wired to it yet (Tasks 5-7).
//
// Pure. Never mutates its input (every export returns `{ ...input, ... }`).
// Never throws — any legacy shape (null, a bare string, missing fields,
// off-enum statuses) still produces a well-formed view, defaulting sensibly.
import { classifyAdvisoryClaims } from './componentReadiness.mjs'

// A synthetic component this adapter ever emits carries ONLY these two
// statuses — 'ready' is never produced, by construction (see the invariant
// note on mapClaimStatus below).
const FAILURE_CLAIM_STATUSES = new Set(['failed', 'product_gap'])
const UNKNOWN_ID = 'unknown'

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asPlainObject(value) {
  return isPlainObject(value) ? value : {}
}

/**
 * Pure: map ANY legacy/off-enum status string onto the one synthetic
 * component status this adapter is willing to assert. Shared by both
 * `adaptLegacyResult` and `adaptLegacyEntry` below — one table, one place.
 *
 * MAPPING TABLE:
 *   'failed'                                                -> 'failed'
 *   'product_gap'   (sub-object-v1 authoring status)         -> 'failed'
 *   'created'                                                -> 'unverified'
 *   'partial'                                                -> 'unverified'
 *   'planned' | 'insert_verified' | 'creation_recipe_unverified'
 *     (sub-object-v1 off-enum authoring statuses)            -> 'unverified'
 *   'skipped' | 'pending' | 'in_progress' | missing/undefined
 *     | any other unrecognized string                        -> 'unverified'
 *
 * 'ready' NEVER appears on the right-hand side — that is the whole point of
 * this adapter (fix A4): a legacy record can claim all it wants that an
 * object was "created", but that claim is downgraded to 'unverified' (an
 * advisory READY CLAIM, not an authoritative one), because it carries no
 * `verification` evidence. Only a genuine component-level `verification`
 * record (outside this module's scope) can ever earn 'ready'.
 *
 * Only `status` is consulted — the boolean `created` field is deliberately
 * NOT read here. Real legacy.json data contains records where the two
 * contradict (e.g. QA-BCED4819-ResponsiveGroup2-Dashboard: `created: true`
 * AND `status: 'failed'` on the very same entry — the creator's own
 * skip_reason/errors[] describe a blocked/aborted attempt that the stale
 * `created` flag never got reset to reflect). Trusting `created` over an
 * explicit failure `status` would resurrect exactly the stale-claim class of
 * bug this whole checklist exists to close, so the more specific, more
 * recently authoritative-sounding signal (`status`) always wins outright.
 */
function mapClaimStatus(statusValue) {
  return FAILURE_CLAIM_STATUSES.has(statusValue) ? 'failed' : 'unverified'
}

// Pure: the ONE synthetic component every adapted view carries. `verification:
// null` is what keeps `componentReady` from ever treating this as
// authoritative — componentReady only trusts `entry.components[]` records
// that pass `validateComponentRecord` (which requires verified_field/
// verified_at/evidence_ref/observed_value), none of which a synthetic record
// carries, regardless of `status`.
function buildSyntheticComponent(componentId, statusValue) {
  return {
    component_id: componentId ?? UNKNOWN_ID,
    status: mapClaimStatus(statusValue),
    verification: null,
  }
}

function buildAdvisoryView(safeRecord, componentId) {
  // CRITICAL (A4): if the input is already component-aware (carries a
  // components array, present at all, even if empty), pass it through UNCHANGED — do NOT clobber
  // real verified components with a synthetic advisory one. The entire point
  // of this adapter is to DOWNGRADE legacy unverified claims to advisory
  // status, not to OVERWRITE genuine verification records.
  if (Array.isArray(safeRecord.components)) {
    return safeRecord
  }

  return {
    ...safeRecord,
    provenance: 'legacy_advisory',
    components: [buildSyntheticComponent(componentId, safeRecord.status)],
    advisory: classifyAdvisoryClaims(safeRecord),
  }
}

/**
 * Pure: adapt a legacy per-object result record (the shape written to
 * `objects/<name>/result.json` — `object_name`, `status`, `errors[]`, cached
 * `location`/`result_path`/etc., no `components[]`) into a component-aware
 * VIEW. Never mutates `result`; every original field is preserved via spread.
 * Never throws — a nullish, non-object, or field-sparse `result` still
 * produces a valid view (component_id defaults to 'unknown').
 *
 * CRITICAL (A4): if `result` is already component-aware (carries a
 * `components[]` array, present at all, even if empty), it is passed through UNCHANGED. Never
 * clobbers real verified components with synthetic advisory ones. A legacy result record
 * from old runs NEVER carries `components[]`; if one does, it is already
 * verified and must not be downgraded or replaced.
 */
export function adaptLegacyResult(result) {
  const safeResult = asPlainObject(result)
  return buildAdvisoryView(safeResult, safeResult.object_name)
}

/**
 * Pure: adapt a legacy MANIFEST entry into the same component-aware VIEW
 * shape as `adaptLegacyResult`. Handles both real legacy shapes:
 *   - legacy flat entries (`strategy_objects[]`/`standalone_files[]`), keyed
 *     by `name`, carrying `created: <boolean>` + `status: <STATUSES enum>`.
 *   - sub-object-v1 `objects[]` entries, keyed by `id` (also carry a `name`
 *     label), with a DUAL `created: <boolean>` + an off-enum authoring
 *     `status` (`planned` / `insert_verified` / `creation_recipe_unverified`
 *     / `product_gap` — see matrix.json `conventions.status_values`).
 * `id` is preferred over `name` when both are present, since sub-object-v1
 * is the id-keyed schema; legacy flat entries have no `id` so `name` is used.
 * Never mutates `entry`; never throws.
 *
 * CRITICAL (A4): if `entry` is already component-aware (carries a
 * `components[]` array, present at all, even if empty), it is passed through UNCHANGED. Never
 * clobbers real verified components with synthetic advisory ones. A legacy manifest entry
 * from old runs NEVER carries `components[]`; if one does, it is already
 * verified and must not be downgraded or replaced.
 */
export function adaptLegacyEntry(entry) {
  const safeEntry = asPlainObject(entry)
  const componentId = safeEntry.id ?? safeEntry.name
  return buildAdvisoryView(safeEntry, componentId)
}
