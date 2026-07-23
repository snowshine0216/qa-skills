// Task 8 Step 3: PURE builder turning gap findings that FALSIFY a value-
// equivalence claim into REVIEWABLE boundary-class proposals (plan-constraints
// "Value equivalence and registry lifecycle"). The standing registry
// (skills/qa-plan-orchestrator/references/value-boundary-classes.md) is only
// ever edited by a human reviewer acting on a proposal — this module performs
// no I/O and the runPhase edge writes ONLY boundary_class_proposals.json
// beside gap_findings.json, never the registry itself.
//
// Lifecycle contract carried on every proposal:
// - one feature's falsified claim creates a FEATURE-LOCAL candidate;
// - shared promotion needs the same mechanism in two independent features or
//   one Critical/P0 shared-component incident, decided by the knowledge
//   curator (never self-approved by the implementer, never by runtime code);
// - the reviewed row records owner, match/yield/false-positive counters,
//   status, and the reviewer's reason.

const trimmed = (value) => String(value ?? '').trim()

const slugify = (value) => trimmed(value)
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')

// Pure: is this falsification block complete enough to review? A proposal
// without a concrete claim or counterexample value is noise, not evidence.
function isReviewable(falsified) {
  return Boolean(
    falsified
    && trimmed(falsified.claim) !== ''
    && trimmed(falsified.counterexample?.value) !== '',
  )
}

// Pure: one finding -> one reviewable proposal, or null when the finding
// falsifies nothing. Never mutates the finding.
export function buildBoundaryClassProposal(finding, { issueKey } = {}) {
  const falsified = finding?.falsified_equivalence
  if (!isReviewable(falsified)) return null
  const counterexample = falsified.counterexample ?? {}
  return {
    class_id: trimmed(falsified.class_id) || slugify(falsified.dimension || falsified.claim),
    falsified_claim: trimmed(falsified.claim),
    dimension: trimmed(falsified.dimension) || null,
    counterexample: {
      value: trimmed(counterexample.value),
      expected: trimmed(counterexample.expected) || null,
      observed: trimmed(counterexample.observed) || null,
    },
    applies_when: trimmed(falsified.applies_when) || null,
    provenance: {
      feature: trimmed(issueKey) || null,
      defect_keys: Array.isArray(finding.defect_keys) ? [...finding.defect_keys] : [],
      pattern_id: trimmed(finding.pattern_id) || null,
      source: 'qa-plan-gap-miner',
    },
    proposed_row: {
      status: 'feature-local-candidate',
      owner: null,
      match_count: 0,
      execution_yield: 0,
      false_positive_count: 0,
    },
    promotion_requires: 'same mechanism in two independent features, or one Critical/P0 shared-component incident',
    suggested_action: 'knowledge curator review: add a feature-local-candidate row to the value-boundary-class registry (or reject with a reason); runtime never edits the registry',
    review: { decided: false, reviewer_reason: null },
  }
}

// Pure: findings array -> proposals array (non-falsifying findings drop out).
export function buildBoundaryClassProposals(findings, context = {}) {
  return (Array.isArray(findings) ? findings : [])
    .map((finding) => buildBoundaryClassProposal(finding, context))
    .filter((proposal) => proposal !== null)
}
