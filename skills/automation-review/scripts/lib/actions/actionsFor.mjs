// Per-finding action indicators (SPEC-actions F3 "Derived, never stored on the Decision"), pure:
//   actionsFor({ kase, hand, approvals, outcomes, results, profile }) → { ticket, fix }, each { state, ref?, reason? }.
// kase = the decided Case (its decision, and spec / build / error for the fix gate); hand = the case's
// hand result { verdict, when } (this run's check, else the decide-time one) or null; results = the
// run-local attempt results { jira, fix } (handoff/<jira|fix>/<slug>.result.json: { status, reason?, at }).
// Clarified in F3: `held` applies to SCRIPT decisions only (a POSSIBLE PROD whose hand check says
// FAIL SCRIPT is resolved by the hand verdict), and `fixed` is never derived here (scorecard, later).
import { gateFor } from '../handoff/gate.mjs'
import { fixPolicyOf, jiraConfigured } from '../handoff/policy.mjs'
import { isConclusive } from '../rules/hand.mjs'
import { latestApproval, latestOutcome, resultSince } from './match.mjs'

const state = (name, extra = {}) => ({ state: name, ...extra })
const withReason = (name, reason) => (reason ? state(name, { reason }) : state(name))
const verdictOf = (hand) => (hand && isConclusive(hand.verdict) ? hand.verdict : null)
const classOf = (kase) => kase.decision?.class ?? null

// A successful attempt whose outcome was never appended (reviewer #5): its result file settles the case (the
// ticket exists / the PR is open), so it is never approved, ready or filed again.
const settledResult = (result, approval, statuses) => (statuses.includes(result?.status) && resultSince(result, approval)
  ? state(result.status, { ...(result.ref ? { ref: result.ref } : {}), reason: 'outcome not recorded' })
  : null)

const failedTicket = (result, approval) => (result?.status === 'failed' && resultSince(result, approval) ? result : null)

const ticketAction = ({ kase, hand, approvals, outcomes, results, profile }) => {
  const verdict = verdictOf(hand)
  if (classOf(kase) !== 'POSSIBLE PROD' || verdict === 'PASS' || verdict === 'FAIL SCRIPT') return state('not-needed')
  if (verdict === null) return state('pending-hand')
  const linked = latestOutcome(outcomes, kase, 'jira-linked')
  if (linked) return state(linked.value.mode === 'linked-existing' ? 'linked' : 'filed', { ref: linked.value.jira })
  const approval = latestApproval(approvals, kase, 'jira')
  const settled = settledResult(results.jira, approval, ['filed', 'linked'])
  if (settled) return settled
  const failed = failedTicket(results.jira, approval)
  if (failed) return withReason('failed', failed.reason)
  if (approval) return withReason('approved', jiraConfigured(profile) ? null : 'handoff.jira not configured')
  return state('awaiting-approval')
}

const FIX_RESULTS = Object.freeze(['failed', 'proposal-only'])

const fixGateOf = (kase, profile) => gateFor(kase, null, [], profile, {}).find((g) => g.target === 'fix')

// A SCRIPT whose gate is not met keeps the gate's reason ("SCRIPT without a resolved spec").
const notCandidate = (kase, hand, profile) => {
  const cls = classOf(kase)
  if (cls === 'POSSIBLE PROD') return verdictOf(hand) === 'FAIL SCRIPT' ? null : state('not-needed')
  if (cls !== 'SCRIPT') return state('not-needed')
  const gate = fixGateOf(kase, profile)
  return gate.eligible ? null : state('not-needed', { reason: gate.reason })
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

const draftPr = (opened) => {
  const left = (opened.value.proposals ?? []).length
  return state('draft-pr', { ref: opened.value.pr, ...(left > 0 ? { reason: `${plural(left, 'proposal')} left for the owner` } : {}) })
}

const fixAction = ({ kase, hand, approvals, outcomes, results, profile }) => {
  const skipped = notCandidate(kase, hand, profile)
  if (skipped) return skipped
  if (classOf(kase) === 'SCRIPT' && kase.decision.couldBeProduct) return state('held', { reason: kase.decision.doubt ?? 'could be product' })
  const opened = latestOutcome(outcomes, kase, 'fix-opened')
  if (opened) return draftPr(opened)
  const approval = latestApproval(approvals, kase, 'fix')
  const settled = settledResult(results.fix, approval, ['draft-pr'])
  if (settled) return settled
  const last = results.fix
  if (FIX_RESULTS.includes(last?.status) && resultSince(last, approval)) return withReason(last.status, last.reason)
  if (approval) return withReason('approved', fixPolicyOf(profile).mode === 'approved-draft' ? null : 'plan-only')
  return state('awaiting-approval')
}

/** @returns {{ ticket: { state, ref?, reason? }, fix: { state, ref?, reason? } }} */
export const actionsFor = ({ kase, hand = null, approvals = [], outcomes = [], results = {}, profile = {} }) => {
  const input = { kase, hand, approvals, outcomes, results: { jira: results.jira ?? null, fix: results.fix ?? null }, profile }
  return { ticket: ticketAction(input), fix: fixAction(input) }
}
