// PURE: risks that no scenario can ever cover, detected where they are MINTED.
//
// The 2026-07-27 BCIN-8194 pilot parked on a structurally unsatisfiable phase-5a
// loop. Phase 3 minted four risks against coordinates the spine's platform_matrix
// does not list; `validateVocabulary` restricts a scenario's `Applies to:` tokens
// to platform_matrix, so those four could never be declared, and phase 5a's
// risk-traceability gate could never pass. The reviewer proved it itself: round 2
// came back with the same 22 violations byte-identical, and the attempts cap would
// have burned three more ~250K-token rounds before halting.
//
// The gate was right; the loop was wrong. Nothing a phase-5a round can produce
// clears a coordinate mismatch, because the mismatch is between phase 3's output
// and phase 2.5's spine.
//
// So detection moves to PHASE 3, where the risks are minted — one round instead
// of five — and the remedy is emitted as data rather than left for a human to
// reconstruct from a violation list. The remedy is deliberately NOT uniform:
//
//   - a coordinate that is real and testable but missing from the spine (the
//     pilot's IServer-Delivery, REST-Subscription, ReportEditor-Panel) belongs in
//     platform_matrix — the spine is incomplete;
//   - a coordinate the spine is CORRECT to withhold (the pilot's Workstation
//     authoring, genuinely unconfirmed) needs a deferred_coverage[] entry with an
//     approval_role and approved_by — an operator signature that must never be
//     fabricated, which is why --defer-risk exists as an explicit CLI verb.
//
// P0/P1 cannot be deferred at all (plan-constraints.md), so the deferral is
// offered only where it is legal.

const trimmed = (value) => String(value ?? '').trim()
const tokenOf = (coordinate) => trimmed(coordinate).split('/')[0]

/**
 * Pure: can a scenario declare this risk coordinate?
 *
 * A BARE token matches any declarable coordinate sharing that token: a risk on
 * `Library-Subscription` is covered by a scenario declaring
 * `Library-Subscription/authoring`. A token/MODE coordinate must match exactly —
 * the mode is the whole claim, and `Workstation-Subscription/authoring` is not
 * covered by `Workstation-Subscription/consumption`.
 */
function isDeclarable(coordinate, declarableSet, declarableTokens) {
  const value = trimmed(coordinate)
  if (declarableSet.has(value)) return true
  return !value.includes('/') && declarableTokens.has(tokenOf(value))
}

const isBlockingPriority = (priority) => priority === 'P0' || priority === 'P1'

/**
 * Pure: the risks whose coordinates are ALL undeclarable and which carry no
 * approved deferral.
 *
 * A risk with even one declarable coordinate is satisfiable — a scenario can
 * declare that one — so only an entirely-undeclarable risk is a deadlock. An
 * EMPTY declarable set means there is no spine to measure against and the check
 * is inert, not that everything fails.
 *
 * @param {{riskVectors: Array, declarableCoordinates: string[], deferredRiskIds: string[],
 *           idMigrations?: Array<{from_id: string, to_id: string}>}} input
 */
export function findUnsatisfiableRisks({ riskVectors, declarableCoordinates, deferredRiskIds, idMigrations }) {
  const declarableSet = new Set((declarableCoordinates ?? []).map(trimmed).filter(Boolean))
  // Legacy-inert, matching this gate's own "legacy runs stay legacy" rule: a run
  // with no spine, or a spine with no platform_matrix, has no declarable set to
  // measure against. Treating that as "everything is undeclarable" would fail
  // every pre-phase-2.5 run for a constraint that does not apply to it.
  if (declarableSet.size === 0) return []
  const declarableTokens = new Set([...declarableSet].map(tokenOf))
  // reconcileRiskVectorIds recomputes semantic ids every phase-3 round, so a
  // deferral signed against an earlier id names a row that no longer carries it.
  // Every other consumer of deferred_coverage resolves through id_migrations
  // (see riskTraceabilityArtifact's validateDeferredEntry); skipping that here
  // would discard a real operator approval and re-halt the run they just cleared.
  const migrate = new Map((idMigrations ?? []).map((m) => [m.from_id, m.to_id]))
  const deferred = new Set((deferredRiskIds ?? []).map((id) => migrate.get(id) || id))

  return (riskVectors ?? [])
    .filter((risk) => Array.isArray(risk?.coordinates) && risk.coordinates.length > 0)
    .filter((risk) => !deferred.has(risk.id))
    .map((risk) => ({
      id: risk.id,
      display_id: risk.display_id || risk.id,
      priority: risk.priority ?? null,
      undeclarable_coordinates: risk.coordinates.filter((c) => !isDeclarable(c, declarableSet, declarableTokens)),
      coordinates: [...risk.coordinates],
    }))
    .filter((row) => row.undeclarable_coordinates.length === row.coordinates.length)
}

function remediesFor(row) {
  const coordinates = row.undeclarable_coordinates.join(', ')
  const deferrable = !isBlockingPriority(row.priority)
  return [
    `Add ${coordinates} to the coverage spine's platform_matrix (and re-run phase 2.5), then re-run phase 3 — correct when the surface is real and testable and the spine merely omits it.`,
    deferrable
      ? `Defer it: bash skills/qa-plan-orchestrator/scripts/run.sh <KEY> --defer-risk ${row.display_id} --reason "<why>" --approved-by "<name>" --approval-role "<role>" — correct when the spine is RIGHT that this surface is unconfirmed. Requires an operator signature; no agent may supply one.`
      : `Deferral is NOT available: ${row.display_id} is ${row.priority}, and P0/P1 direct coverage is mandatory and cannot be trimmed or deferred. The coordinate must be added to platform_matrix, or the risk itself re-scoped in phase 3.`,
  ]
}

/**
 * Pure: the machine-readable remedy written to
 * `context/unsatisfiable_risk_coordinates_<KEY>.json`.
 */
export function buildUnsatisfiableReport({ featureId, rows, declarableCoordinates }) {
  return {
    feature_id: featureId,
    declarable_coordinates: [...(declarableCoordinates ?? [])],
    risks: rows.map((row) => ({
      id: row.id,
      display_id: row.display_id,
      priority: row.priority,
      undeclarable_coordinates: [...row.undeclarable_coordinates],
      deferrable: !isBlockingPriority(row.priority),
      remedies: remediesFor(row),
    })),
  }
}

/** Pure: the phase-3 failure text. */
export function renderUnsatisfiableFailure({ featureId, rows, reportPath }) {
  return [
    `phase-3 risk gate: ${rows.length} risk(s) for ${featureId} name coordinates that NO SCENARIO CAN DECLARE.`,
    "  A scenario's `Applies to:` tokens are restricted to the coverage spine's platform_matrix, so a risk",
    '  whose coordinates all fall outside it can never be covered — and phase 5a\'s risk-traceability gate',
    '  can never pass. Failing here costs one round; the same defect found at phase 5a burns the attempt cap.',
    ...rows.map((row) => `  - ${row.display_id} (${row.priority ?? 'no priority'}): ${row.undeclarable_coordinates.join(', ')}`),
    `  Per-risk remedies (add to platform_matrix, or --defer-risk with an approval): ${reportPath}`,
  ].join('\n')
}
