// Stamp the resolved feature decision onto run.json.
//
// The facts already exist in two other places — task.json carries feature_type
// and legacy_reference, and the parity-map shard carries the persisted answer —
// but `run_report.json` builds its provenance block from run.json ALONE, and S7
// compares reports. The 2026-07-27 BCIN-8194 pilot could not tell from its own
// report that it was a parity-port run, which is exactly the axis the backtest
// cohort stratifies on.
//
// Stamped at RESOLUTION time (phase 2.5), not at run start: the decision is not
// known at phase 0, and a --feature-type correction on a later --resume must
// overwrite a stale stamp rather than be ignored.
//
// Never throws. Provenance is metadata about a run and must not be the thing
// that fails one.

const orNull = (value) => {
  const text = String(value ?? '').trim()
  return text || null
}

/**
 * Pure-ish: assigns the decision fields onto `run` and returns it.
 *
 * @param {object} run - the run.json object, mutated in place (matching
 *   stampProvenance.mjs's existing contract so callers save once).
 * @param {?{feature_type, legacy_reference, capability_applicability, source}} decision
 */
export function stampDecisionProvenance(run, decision) {
  if (!run || !decision) return run
  const answered = {
    event: 'answered',
    feature_type: orNull(decision.feature_type),
    capability_applicability: orNull(decision.capability_applicability),
    legacy_reference: orNull(decision.legacy_reference),
    source: orNull(decision.source),
    ...(decision.timestamp ? { ts: decision.timestamp } : {}),
  }
  const chain = Array.isArray(run.decision_chain) ? run.decision_chain : []
  return Object.assign(run, {
    feature_type: orNull(decision.feature_type),
    legacy_reference: orNull(decision.legacy_reference),
    capability_applicability: orNull(decision.capability_applicability),
    routing_source: orNull(decision.source),
    decision_chain: [...chain, answered],
  })
}
