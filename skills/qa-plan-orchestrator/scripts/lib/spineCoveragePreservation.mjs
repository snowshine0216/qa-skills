// Ship-blocked fix round 1, P0-C / round 2, Finding 2: the orchestrator-
// owned-field carry-forward leg of the v2 spine contract — split out of
// spineCompletenessContract.mjs (which remains the composition root,
// re-exporting carryForwardOrchestratorOwnedFields for finalizeSpineContract.mjs).
//
// `spine_contract_version` and `source_accounting` are orchestrator-owned
// (RD-Q1/OQ-1) — the resolver is contractually FORBIDDEN from authoring
// them, so a --refine re-resolution's fresh output must never be trusted to
// carry them; both are STRIPPED from the fresh spine here. The v2 STAMP is
// carried forward from the stale spine (a v2 plan must never silently
// revert to pre-002). `source_accounting` is NOT carried forward (round 2,
// F2): the stale block describes evidence as it stood at authoring time and
// goes stale/lying the moment evidence drifts — the refine caller re-derives
// it from CURRENT inputs and attaches it itself. `taxonomy_dispositions` is
// carried forward ONLY when the fresh output omits the field — a fresh
// re-resolution legitimately UPDATING dispositions (e.g. a previously
// `deferred` axis is now genuinely covered) must not be clobbered back.
// Round 2, Finding 5: an EMPTY-ARRAY fresh value against a non-empty stale
// set counts as omitted too — `taxonomy_dispositions: []` carries zero
// information, but clobbering the stale rows with it fails the v2
// completeness check on every non-mechanically-covered axis, going
// perpetually stale.
export function carryForwardOrchestratorOwnedFields(freshSpine, staleSpine) {
  const stale = staleSpine || {}
  const fresh = freshSpine || {}
  const { spine_contract_version: _droppedSCV, source_accounting: _droppedSA, ...freshRest } = fresh
  return {
    ...freshRest,
    ...(stale.spine_contract_version !== undefined ? { spine_contract_version: stale.spine_contract_version } : {}),
    ...(freshOmitsDispositions(freshRest, stale) ? { taxonomy_dispositions: stale.taxonomy_dispositions } : {}),
  }
}

function freshOmitsDispositions(fresh, stale) {
  if (stale.taxonomy_dispositions === undefined) return false
  const freshDisp = fresh.taxonomy_dispositions
  if (freshDisp === undefined) return true
  return Array.isArray(freshDisp) && freshDisp.length === 0
    && Array.isArray(stale.taxonomy_dispositions) && stale.taxonomy_dispositions.length > 0
}
