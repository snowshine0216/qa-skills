// Pure: which proposed collapses may proceed, and which the run has to stop and
// ask about.
//
// There is exactly ONE path to `confirmed`: a complete, valid decision whose
// semantic identity matches the proposal (or a proven legacy alias). No confidence signal the
// resolver emits — `equivalence_status: "verified"`, a `collapse_supports` tag,
// a long evidence list — moves a proposal out of `pending`, and neither does a
// decision about any other key.
//
// That is deliberately blunt, and it is the plan's cross-surface parity rule
// generalized rather than special-cased. A predicate like "auto-confirm a
// verified collapse" would have auto-confirmed the 2026-07-28 BCIN-8194
// localization claim, which was marked verified and was wrong. Special-casing
// parity would leave the same hole open for every non-parity claim. So the flag
// on the proposal drives how the halt document PRESENTS the question, and the
// gate itself trusts nothing.
//
// `reject` is not "unconfirmed". It is an answer on file that this collapse must
// not happen, so a spine that proposes it again is a spine to re-resolve — not a
// question to ask a second time.

import { resolveCollapseDecision } from './collapseDecisionIdentity.mjs'

/** The two answers `--confirm-collapse` accepts. */
export const COLLAPSE_VERDICTS = Object.freeze(['accept', 'reject'])

const isFilled = (value) => typeof value === 'string' && value.trim() !== ''

/**
 * Pure: is this a COMPLETE answer?
 *
 * Fail-closed, mirroring designMapStore's rule: a half-filled entry must never
 * suppress the halt that would have asked properly. An accept with no signature
 * is not an operator decision, it is a blank that looks like one.
 */
export function isCompleteDecision(decision) {
  return Boolean(decision)
    && typeof decision === 'object'
    && COLLAPSE_VERDICTS.includes(decision.verdict)
    && isFilled(decision.decided_by)
    && isFilled(decision.decided_at)
}

/**
 * Pure: partition proposals against the map's decisions.
 *
 * Returns `{ confirmed, rejected, pending, halts }`. `confirmed` and `rejected`
 * carry `{ proposal, decision }`; `pending` carries bare proposals, because
 * there is no decision to carry. `halts` is true when anything is pending or
 * rejected — the caller does not have to re-derive the halt condition from
 * three array lengths and get it subtly wrong.
 */
export function partitionCollapseProposals({ proposals = [], decisions = {}, aliases } = {}) {
  const confirmed = []
  const rejected = []
  const pending = []

  for (const proposal of proposals) {
    // Semantic-bearing exact decision first, then the explicit legacy alias
    // registry. Legacy accepts without a provable member set must be renewed.
    const decision = resolveCollapseDecision({ proposal, decisions, aliases })
    if (!isCompleteDecision(decision)) {
      pending.push(proposal)
    } else if (decision.verdict === 'accept') {
      confirmed.push({ proposal, decision })
    } else {
      rejected.push({ proposal, decision })
    }
  }

  return { confirmed, rejected, pending, halts: pending.length > 0 || rejected.length > 0 }
}
