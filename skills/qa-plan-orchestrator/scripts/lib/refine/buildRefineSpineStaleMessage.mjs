// Pure: the REFINE_SPINE_STALE remediation text, split by resolveRefineSpine's real
// outcome (Finding 2, extended by P1). The bootstrap case ('absent' — no
// coverage_spine.json ever existed for this run) must never tell the operator to
// "re-run --refine": --refine only refreshes an existing spine, it never creates one,
// so that remediation would loop forever. The malformed case (P1 — `malformed` set,
// coverage_spine.json exists but failed to parse) gets its OWN distinct, visible
// message naming the exact path and parse error — collapsing it into either the
// bootstrap wording (which sends the operator to a phase 2.5 that PHASE_ALREADY_COMPLETE
// will just no-op) or the generic degraded wording (which never mentions the file is
// actually corrupt, not just unrefreshed) would leave the corruption effectively
// invisible. The plain degraded case (a prior, PARSEABLE spine exists but this round's
// resolver output was missing/invalid) keeps the original check/re-run wording, since
// re-running --refine legitimately retries the resolver dispatch. Moved verbatim out
// of refine.mjs (batch-7, step 5: spine refresh) — this is the pure formatter
// runRefine calls with resolveRefineSpine's real { status, spineMalformed } outcome.
export function buildRefineSpineStaleMessage(status, malformed) {
  if (status === 'absent') {
    return 'REFINE_SPINE_STALE: no coverage_spine.json exists for this run — refine proceeds without spine dimensions; to add them, run the phase pipeline (phase 2.5) for this feature first'
  }
  if (malformed) {
    return `REFINE_SPINE_MALFORMED: ${malformed.path} — ${malformed.error}; fix or delete the file, then re-run --refine`
  }
  return 'REFINE_SPINE_STALE: spine not re-resolved against new evidence this round — dimensions may lag; check coverage_spine.json / refine_spine_resolution.json and re-run --refine'
}
