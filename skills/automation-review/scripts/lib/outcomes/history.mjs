// History API (SPEC-outcomes "History API"), pure: historyFor(caseKey, { runs, outcomes, asOf })
// → { calls, ownerDecision, openCalls, suspendedCalls }:
//   calls          the last 5 calls on the TC (latest first, runs on or before asOf), each with its
//                  class, the hand verdict that settles it (an Outcome naming it, or naming none
//                  and dated on/after it when it is the latest call on or before the verdict) and
//                  its clearance (with what the clearance settles: clearanceSettles) and the Jira
//                  key of the latest jira-linked Outcome that settles it (`jira`, else null; R-DUP)
//   ownerDecision  the latest call carried forward from an owner answer (decidedBy 'owner'), or null
//   openCalls      caseIds of the TC's calls that are still open (openCalls.openCallsFrom)
//   suspendedCalls caseIds of the TC's suspended calls (openCalls.suspendedCallsFrom, owner 2026-11-19)
// runs = [{ runId, reviewDate, calls: [{ caseId, class, knownRef, decidedBy, … }] }], any order.
import { clearanceSettles } from '../../../../../lib/qa-review/index.mjs'
import { openCallsFrom, suspendedCallsFrom } from './openCalls.mjs'

export const HISTORY_CALLS = 5

const latestFirst = (a, b) => (a.reviewDate < b.reviewDate ? 1 : a.reviewDate > b.reviewDate ? -1 : a.caseId < b.caseId ? 1 : -1)

const callsOf = (caseKey, runs, asOf) => runs
  .filter((r) => r.reviewDate <= asOf)
  .flatMap((r) => (r.calls ?? []).map((c) => ({ runId: r.runId, reviewDate: r.reviewDate, ...c })))
  .filter((c) => typeof c.caseId === 'string' && c.caseId.endsWith(`:${caseKey}`))
  .toSorted(latestFirst)

const handWhen = (o) => o.value?.when ?? String(o.observedAt ?? '').slice(0, 10)

const handTarget = (calls, o) => (o.settles ? calls.find((c) => c.caseId === o.settles) : calls.find((c) => c.reviewDate <= handWhen(o)))

const handFor = (call, calls, hands) => {
  const own = hands.filter((o) => handTarget(calls, o) === call).toSorted((a, b) => (handWhen(a) < handWhen(b) ? 1 : -1))[0]
  return own ? { verdict: own.value.verdict, when: handWhen(own), jira: own.value.jira ?? null } : null
}

const clearanceFor = (call, clearances) => {
  const c = clearances.find((o) => o.value?.call === call.caseId)
  if (!c) return null
  return { attribution: c.value.attribution ?? null, passRun: c.value.passRun ?? null, observedAt: c.observedAt, settles: clearanceSettles(c.value.attribution, call.class) }
}

const jiraFor = (call, links) =>
  links.filter((o) => o.settles === call.caseId).toSorted((a, b) => (a.observedAt < b.observedAt ? 1 : -1))[0]?.value?.jira ?? null

const ownerDecisionOf = (calls) => {
  const owner = calls.find((c) => c.decidedBy === 'owner')
  return owner ? { caseId: owner.caseId, reviewDate: owner.reviewDate, class: owner.class, knownRef: owner.knownRef ?? null } : null
}

const asOpenCall = (caseKey) => (c) => ({ origin: 'areview', id: c.caseId, runId: c.runId, caseKey, reviewDate: c.reviewDate, class: c.class })

export const historyFor = (caseKey, { runs = [], outcomes = [], asOf }) => {
  const calls = callsOf(caseKey, runs, asOf)
  const mine = outcomes.filter((o) => o.caseKey === caseKey)
  const hands = mine.filter((o) => o.event === 'hand-verdict')
  const clearances = mine.filter((o) => o.event === 'clearance')
  const links = mine.filter((o) => o.event === 'jira-linked')
  const shown = calls.slice(0, HISTORY_CALLS).map((call) => ({
    caseId: call.caseId, runId: call.runId, reviewDate: call.reviewDate, class: call.class, knownRef: call.knownRef ?? null, decidedBy: call.decidedBy ?? null,
    hand: handFor(call, calls, hands), jira: jiraFor(call, links), clearance: clearanceFor(call, clearances),
  }))
  const input = { areview: calls.map(asOpenCall(caseKey)), outcomes: mine, asOf }
  const ids = (list) => list.map((c) => c.id)
  return { calls: shown, ownerDecision: ownerDecisionOf(calls), openCalls: ids(openCallsFrom(input)), suspendedCalls: ids(suspendedCallsFrom(input)) }
}
