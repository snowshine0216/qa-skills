// Pure: G4 routing-unconfirmed gate — parity-signal predicate + the
// HALT_ROUTING_UNCONFIRMED renderer (mirrors uxPreflightHalt.mjs). Fired by
// runPhase2_5 BEFORE the resolver dispatch; exit code 5 (distinct from 3/4).
// CONTEXT.md "Routing-unconfirmed halt".

// Fix round 1, Finding 1: word-bounded tokens — the bare substrings "parity"
// and "port" false-matched inside ordinary QA-tool prose ("Report Editor",
// "export", "support", "disparity"), tripping a spurious halt on nearly every
// Report-Editor feature. \b-anchoring keeps genuine standalone occurrences
// ("parity with Developer", "legacy Web port") matching.
const PARITY_SIGNAL_RE = /\bparity\b|\bport\b|\breplicat\w*|\bdeveloper\b|\bworkstation\b|\bold[-\s]?web\b|\blegacy\b/i

export function hasParitySignal(text) {
  return PARITY_SIGNAL_RE.test(String(text || ''))
}

export function matchedParitySignals(text) {
  const matches = String(text || '').match(new RegExp(PARITY_SIGNAL_RE, 'gi')) || []
  return [...new Set(matches.map((s) => s.toLowerCase().replace(/\s+/g, ' ')))]
}

// A T3 / type_unconfirmed routing WITH parity signals in the evidence must halt
// rather than silently mis-route a parity-port feature as an enhancement (G4).
export function shouldHaltRouting(routing, text) {
  const unconfirmed = Boolean(routing && (routing.type_unconfirmed || routing.tier === 'T3'))
  return unconfirmed && hasParitySignal(text)
}

// Pure (Fix round 2, Finding 1): a refine re-entry's strictly-worse
// re-resolution must never overwrite a previously-confirmed routing — never
// confirmed -> unconfirmed, never non-null legacy_reference -> null. When the
// task carries a confirmed feature_type and the re-resolution is unconfirmed
// (or lost the type entirely), return a routing that preserves the task's
// confirmed fields; otherwise return the SAME reference, so the caller can
// detect an actual discard by identity and warn about it.
export function preserveConfirmedRouting(task, routing) {
  const taskConfirmed = Boolean(task && task.feature_type && !task.type_unconfirmed)
  const reResolutionWorse = Boolean(routing && (routing.type_unconfirmed || !routing.feature_type))
  if (!taskConfirmed || !reResolutionWorse) return routing
  return {
    ...routing,
    feature_type: task.feature_type,
    legacy_reference: routing.legacy_reference ?? task.legacy_reference ?? null,
    type_unconfirmed: false,
    source: 'task-preserved',
    evidence: `previously-confirmed routing preserved on refine re-entry (worse re-resolution discarded: ${routing.evidence ?? 'none'})`,
  }
}

export function renderRoutingHalt({ featureId, evidence }) {
  return [
    'HALT_ROUTING_UNCONFIRMED',
    'PHASE: phase2_5',
    `FEATURE: ${featureId}`,
    `REASON: routing is an unconfirmed T3 guess but parity signals (${evidence}) appear in the`,
    '  feature evidence — a parity-port feature must be routed with a real legacy_reference before',
    '  the coverage spine is resolved, or the legacy capability matrix is never consulted.',
    'NEXT_ACTION: re-run with --feature-type "parity of <surface>" (or export FQPO_FEATURE_TYPE),',
    '  then re-run with --resume. The answer is persisted to references/parity-map.json at finalize,',
    '  so this feature is asked at most once ever.',
  ].join('\n')
}
