// hand-verdict events the hand check wrote (source.kind 'hand-check'; T21 follow-up). Pure.
// hand-resume appends one event per TC a check covers, including the results that never get a final
// hand/<slug>.json: BLOCKED at once (unresolved account / openUrl), INCONCLUSIVE (no output) and
// invalid output. An event is an executor hand record only for a call no hand file covers (own or as
// an inherited sibling), so a file and its duplicate event count once. The call the event settles (or
// attaches to, as openCalls does) is its row; per row the call's own event beats an inherited one,
// then the later when, then the later line. The run is the hand check's: from the source ref
// (`<runId> hand/<slug>.json`), else the representative's or the settled caseId's run.
import { parseRunId, runIdOfCaseId } from '../../../../../../lib/qa-review/index.mjs'
import { dayOf, eventTarget } from './personHands.mjs'

const isCheckVerdict = (o) => o?.event === 'hand-verdict' && o.source?.kind === 'hand-check'

const runOf = (o) => {
  const fromRef = String(o.source?.ref ?? '').split(' ')[0]
  if (parseRunId(fromRef)) return fromRef
  return runIdOfCaseId(o.value.representative ?? o.settles ?? '') ?? null
}

const handOf = (o, n, ref) => ({
  record: { caseId: o.settles ?? null, verdict: o.value.verdict, class: null, when: dayOf(o), jira: o.value.jira ?? null, siblings: [] },
  inherited: o.value.inherited === true, ref: `${ref}#L${n}`, n, by: 'hand-check', runId: runOf(o),
})

const better = (a, b) => {
  if (a.inherited !== b.inherited) return a.inherited ? b : a
  if (a.record.when !== b.record.when) return a.record.when > b.record.when ? a : b
  return b.n > a.n ? b : a
}

/** Valid outcome lines, their file ref, the areview calls and the row ids hand files cover → { index, warnings }. */
export const checkEventHands = (lines, ref, calls, coveredRowIds) => {
  const rowIds = new Set(calls.map((c) => c.rowId))
  const read = lines.filter((l) => isCheckVerdict(l.value)).map((l) => ({ l, rowId: eventTarget(l.value, calls, rowIds) }))
  const warnings = read.filter((r) => r.rowId === null)
    .map(({ l }) => ({ ref: `${ref}#L${l.n}`, reason: 'HAND_WITHOUT_CALL', detail: l.value.settles ?? l.value.caseKey }))
  const index = read.filter((r) => r.rowId !== null && !coveredRowIds.has(r.rowId)).reduce((map, { l, rowId }) => {
    const hand = handOf(l.value, l.n, ref)
    return new Map(map).set(rowId, map.has(rowId) ? better(map.get(rowId), hand) : hand)
  }, new Map())
  return { index, warnings }
}
