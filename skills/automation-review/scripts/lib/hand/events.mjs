// hand-verdict outcomes of a hand check (SPEC-outcomes "Who records what": hand-check writes them,
// through outcomes/events.mjs appendOutcomes, the one writer of outcomes.jsonl). Pure. One event
// per TC the check covers: the representative settles its own call; each sibling (a cluster
// member, or an earlier open call on the same TC) settles its call with `inherited: true` and the
// representative's caseId. Every verdict is recorded, BLOCKED and INCONCLUSIVE included (they
// settle nothing; they are the reason the scorecard shows). The Jira key only when the agent named one.
import { API_VERSION, runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'

const caseKeyOf = (caseId) => caseId.slice(runIdOfCaseId(caseId).length + 1)

const eventFor = (result, { runId, observedAt }) => (caseId, inherited) => ({
  apiVersion: API_VERSION, kind: 'Outcome', caseKey: caseKeyOf(caseId), settles: caseId, event: 'hand-verdict',
  value: {
    verdict: result.verdict, when: result.when,
    ...(result.jira ? { jira: result.jira } : {}),
    ...(inherited ? { inherited: true, representative: result.caseId } : {}),
  },
  observedAt, source: { kind: 'hand-check', ref: `${runId} hand/${result.slug}.json` },
})

/**
 * @param {object[]} results results.mjs results
 * @param {{ runId, observedAt: string (ISO UTC) }} ctx
 */
export const handVerdictEvents = (results, ctx) => results.flatMap((r) => {
  const make = eventFor(r, ctx)
  return [make(r.caseId, false), ...r.siblings.map((s) => make(s.caseId, true))]
})
