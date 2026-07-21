// The typed halt capability-discovery throws on a confident proposal (Batch
// 2B split of capabilityDiscovery.mjs; final-whole-branch-review fix,
// docs/2026-07-17-capability-evidence-acquisition/plan.md). Both exports here
// are PURE — no I/O, no mutation, no clock.

// Typed identity for the discovery halt. Before this class existed,
// ensureCapabilityEvidence.mjs threw a plain `Error` here — which meant
// `prepareRefineCapabilityEvidence`'s catch (refine.mjs) could not tell this
// halt (a control-flow ASK, never a failure) apart from a genuine
// capability-evidence FAILURE, and silently demoted it to a
// CAPABILITY_EVIDENCE_PREPARE_FAILED warning + stale-degrade instead of
// re-throwing it. `instanceof CapabilityDiscoveryHalt` is what lets that
// catch re-throw this one case alongside OrchestratorSpawnSignal without
// weakening the catch's genuine-failure degrade policy for everything else.
// Deliberately still an ordinary, code-less `Error` subclass — SKILL.md's
// exit-code table documents this halt as "intentionally not its own code"
// (falls into the generic exit-1 bucket on every leg), and that stays true:
// this class exists for `instanceof` control flow, not to mint a new exit
// code.
export class CapabilityDiscoveryHalt extends Error {
  constructor(message) {
    super(message)
    this.name = 'CapabilityDiscoveryHalt'
  }
}

// Pure: the halt text ensureCapabilityEvidence throws on a proposal. Mirrors
// routingHalt.mjs's renderDecisionHalt shape (HALT_*/PHASE/FEATURE/REASON/
// NEXT_ACTION) — the established UX, not a new one. Both branches reuse the
// SAME declaration channel/grammar renderDecisionHalt already documents.
//
// ROUND 2 (Important 1): this text previously told operators that a
// declaration "that omits capability_matrix" would fall through to the
// research lane. It did not — capability_matrix never enters the `decision`
// object, so an identical declaration produced an identical proposal and the
// SAME halt, forever (reproduced: three consecutive attempts, three identical
// halts). There was no way to reject a proposal while keeping
// capability_applicability=required and a correct legacy_reference. Both
// branches below are now real, and each is pinned by a test — a NEXT_ACTION
// that provably cannot work is worse than none, because it burns operator
// trust in every other halt this system prints.
//
// `mode` ('fresh' | 'refine', final-whole-branch-review fix): the re-entry
// command differs by leg and naming the wrong one IS this plan's signature
// bug class (the original permanent wedge; Task 5's own discovery halt before
// its confirm/reject channel existed; Task 6's --resume). Verified, not
// assumed: run.sh's `--refine <KEY>` branch is a separate VERB with its own
// flag parser that has NO `--resume` option at all (mutually exclusive with
// the phase-pipeline branch that owns --resume) — so telling a --refine
// operator "then --resume" is a NEXT_ACTION that cannot be followed. On the
// refine leg the correct re-entry is re-running `--refine <KEY>` itself
// (optionally with --feature-type in the SAME invocation, exactly as
// REQUIRED_CONSUMPTION_NEXT_ACTION's sibling text already does for that
// gate). Defaults to 'fresh' so every existing caller/test that omits `mode`
// keeps the pre-existing (correct, for that leg) --resume wording.
export function renderCapabilityDiscoveryHalt({ featureId, decision, candidate, mode = 'fresh' }) {
  const d = decision || {}
  const base = `feature_type=${d.feature_type ?? '<type>'} legacy_reference=${d.legacy_reference ?? '<surface>'} capability_applicability=required`
  const isRefine = mode === 'refine'
  const reentry = isRefine ? `--refine ${featureId}` : '--resume'
  const acceptFlag = `--feature-type "${base} capability_matrix=${candidate.slug}"`
  const rejectFlag = `--feature-type "${base} capability_matrix_rejected=${candidate.slug}"`
  const acceptCmd = isRefine ? `${reentry} ${acceptFlag}` : acceptFlag
  const rejectCmd = isRefine ? `${reentry} ${rejectFlag}` : rejectFlag
  return [
    'HALT_CAPABILITY_DISCOVERY_PROPOSED',
    `PHASE: ${isRefine ? 'refine' : 'phase2_5'}`,
    `FEATURE: ${featureId}`,
    'REASON: an existing knowledge-base capability-matrix article scores above the discovery threshold',
    "  against this feature's legacy_reference. Discovery only PROPOSES — it never binds a capability",
    '  article on its own (a fuzzy match silently installing a real capability_reference_hash is the',
    '  exact failure that hash exists to prevent).',
    `  candidate: ${candidate.slug} (score ${candidate.score.toFixed(2)}, status ${candidate.status}, title "${candidate.title}")`,
    `  legacy_reference: ${d.legacy_reference ?? 'null'}`,
    `NEXT_ACTION: ACCEPT or REJECT this candidate, then ${reentry}. Nothing is written until you do.`,
    '  ACCEPT — the candidate is the right article for this legacy surface:',
    `    ${acceptCmd}`,
    '    Persists capability_matrix (+ its reference hash) to the parity-map shard through the SAME',
    '    association writer the remote-research lane uses (parityMapStore.associateCapabilityArticle).',
    '  REJECT — the candidate is NOT the right article; research this surface instead:',
    `    ${rejectCmd}`,
    '    Records the rejection on the shard (bound to THIS legacy_reference) and falls through to the',
    `    remote-research lane. It binds nothing and writes no capability_reference_hash. The rejection`,
    `    persists, so subsequent ${reentry} runs do not re-ask; correcting legacy_reference later`,
    '    re-asks deliberately, because a rejection answers only for the reference it was made against.',
    '  Both answers keep capability_applicability=required. Do NOT declare not-applicable to escape a',
    '  wrong candidate — that field is reserved for an honest disproof that legacy research is needed',
    '  at all, and it would gate off the capability lane entirely rather than research this surface.',
  ].join('\n')
}
