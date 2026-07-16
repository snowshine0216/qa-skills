// Gate checks (spec §9, plan Task 18b). Pure: derives every gate row from
// the already-computed `perCase` rows + `aggregate` macro metrics. No I/O,
// no mutation.
//
// `current_key_exclusion`, `generic_sweep`, `no_result_filled`, and
// `xmind_discovery_conversion` are exact case/row counts (spec §9: "exact
// case counts, not averages") -- 0 is the passing value. `recall_at_5`,
// `ndcg_at_5`, and `precision_at_5` compare full-precision macro values.
//
// `stale_cache` and `provenance_invalid_credited` (I1, adversarial review):
// this pure evaluator never touches disk cache or a live
// coverage_spine.json, so it cannot measure either invariant itself. They
// used to be hardcoded `{ok:true, value:0}` stubs here -- compile-time-true
// regardless of what the ranker/manifest/provenance code actually did, so a
// real regression in force-refresh generation-scoping or provenance
// consumption accounting would never fail this "frozen 9-gate" report. Now
// they DEFAULT to an explicitly failing/not-measured row (see
// notMeasuredGate below) so a caller that forgets to measure them fails
// loudly instead of silently passing; the caller (benchmarks/sibling-
// retrieval/run-eval.mjs, via staleCacheGate.mjs/provenanceGate.mjs) passes
// the REAL measured result through `externalGates`.

const GATE_THRESHOLDS = {
  current_key_exclusion: { threshold: 0, unit: 'cases' },
  recall_at_5: { threshold: 1, unit: 'ratio' },
  ndcg_at_5: { threshold: 0.85, unit: 'ratio' },
  precision_at_5: { threshold: 0.6, unit: 'ratio' },
  generic_sweep: { threshold: 0, unit: 'cases' },
  no_result_filled: { threshold: 0, unit: 'cases' },
  xmind_discovery_conversion: { threshold: 0, unit: 'cases' },
}

function countCurrentKeyViolations(perCase) {
  return perCase.filter((c) => c.flags.current_key_exclusion && c.retrieved.some((r) => r.page_key === c.profile.current_key))
    .length
}

// A "generic sweep" is an empty/weak-metadata profile (no phrase, no
// distinctive token -- spec §4's own "insufficient retrieval metadata"
// condition) that nonetheless returned a non-empty selection. By
// construction the real ranker's eligibility rule makes this impossible
// (phrase-or-two-distinct-token is required), so this count should always
// be 0 against the real ranker; the gate still measures it directly rather
// than assuming it.
function countGenericSweepViolations(perCase) {
  return perCase.filter((c) => c.flags.weak_profile && c.retrieved.length > 0).length
}

function countNoResultFilled(perCase) {
  return perCase.filter((c) => c.type === 'no-result' && c.retrieved.length > 0).length
}

function countXmindMisses(perCase) {
  return perCase.reduce((sum, c) => sum + c.flags.xmind_only_misses, 0)
}

function gateRow(value, { threshold, unit }, ok) {
  return { ok, value, threshold, unit }
}

function overrideThreshold(name, gates) {
  return { ...GATE_THRESHOLDS[name], ...(gates?.[name] || {}) }
}

// A gate this pure evaluator cannot measure itself: absent an externally
// supplied `{ok,value,threshold,unit}` row, it reports itself as failing and
// explicitly `unit:'not-measured'` -- never a silent, indistinguishable pass.
function externalOrNotMeasuredGate(name, externalGates) {
  const provided = externalGates?.[name]
  if (provided && typeof provided === 'object') {
    return { ok: Boolean(provided.ok), value: provided.value, threshold: provided.threshold, unit: provided.unit }
  }
  return { ok: false, value: null, threshold: 0, unit: 'not-measured' }
}

export function computeGateResults({ perCase, aggregate, gates, externalGates }) {
  const currentKeyViolations = countCurrentKeyViolations(perCase)
  const genericSweepViolations = countGenericSweepViolations(perCase)
  const noResultFilled = countNoResultFilled(perCase)
  const xmindMisses = countXmindMisses(perCase)

  const currentKeyGate = overrideThreshold('current_key_exclusion', gates)
  const recallGate = overrideThreshold('recall_at_5', gates)
  const ndcgGate = overrideThreshold('ndcg_at_5', gates)
  const precisionGate = overrideThreshold('precision_at_5', gates)
  const genericSweepGate = overrideThreshold('generic_sweep', gates)
  const noResultGate = overrideThreshold('no_result_filled', gates)
  const xmindGate = overrideThreshold('xmind_discovery_conversion', gates)

  return {
    current_key_exclusion: gateRow(currentKeyViolations, currentKeyGate, currentKeyViolations <= currentKeyGate.threshold),
    recall_at_5: gateRow(aggregate.recall_at_5, recallGate, aggregate.recall_at_5 === recallGate.threshold),
    ndcg_at_5: gateRow(aggregate.ndcg_at_5, ndcgGate, aggregate.ndcg_at_5 >= ndcgGate.threshold),
    precision_at_5: gateRow(aggregate.precision_at_5, precisionGate, aggregate.precision_at_5 >= precisionGate.threshold),
    generic_sweep: gateRow(genericSweepViolations, genericSweepGate, genericSweepViolations <= genericSweepGate.threshold),
    no_result_filled: gateRow(noResultFilled, noResultGate, noResultFilled <= noResultGate.threshold),
    xmind_discovery_conversion: gateRow(xmindMisses, xmindGate, xmindMisses <= xmindGate.threshold),
    // Externally measured (see module comment) -- this pure evaluator has no
    // disk cache and no coverage_spine.json to inspect itself.
    stale_cache: externalOrNotMeasuredGate('stale_cache', externalGates),
    provenance_invalid_credited: externalOrNotMeasuredGate('provenance_invalid_credited', externalGates),
  }
}
