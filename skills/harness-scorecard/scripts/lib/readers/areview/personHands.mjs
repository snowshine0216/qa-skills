// Person-recorded hand verdicts (T21 step 0). Pure. `run.sh outcome add … --event hand-verdict`
// appends a hand-verdict Outcome with source.kind 'person' to outcomes.jsonl; it settles a call like
// a hand file does. hand-resume also writes one hand-verdict event per check (source.kind
// 'hand-check'); those are executor records, read by checkEvents.mjs only where no hand file covers
// the call. A named call (settles) maps to its row; settles null attaches as
// automation-review's openCalls does: the TC's latest call reviewed on or before the verdict date.
import { rowIdOfCaseId } from './hands.mjs'

export const dayOf = (o) => o.value.when ?? String(o.observedAt ?? '').slice(0, 10)

// The TC's latest call reviewed on or before `when` (calls: [{ rowId, caseKey, reviewDate }]).
const latestBefore = (calls, caseKey, when) =>
  calls.filter((c) => c.caseKey === caseKey && c.reviewDate <= when).toSorted((a, b) => b.reviewDate.localeCompare(a.reviewDate))[0] ?? null

/** The row an Outcome settles: its named call's row (when read), else the TC's latest call on or before it; or null. */
export const eventTarget = (o, calls, rowIds) => {
  if (o.settles) {
    const id = rowIdOfCaseId(o.settles)
    return id !== null && rowIds.has(id) ? id : null
  }
  return latestBefore(calls, o.caseKey, dayOf(o))?.rowId ?? null
}

const handOf = (o, n, ref) => ({
  record: { caseId: o.settles ?? null, verdict: o.value.verdict, class: null, when: dayOf(o), jira: o.value.jira ?? null, siblings: [] },
  inherited: false, ref: `${ref}#L${n}`, n, by: 'person', runId: null,
})

const later = (a, b) => (b.record.when > a.record.when || (b.record.when === a.record.when && b.n > a.n) ? b : a)

const isPersonVerdict = (o) => o?.event === 'hand-verdict' && o.source?.kind === 'person'

/** Valid outcome lines [{ n, value }] of file `ref`, the areview calls → { index: Map rowId → hand, warnings }. */
export const personHands = (lines, ref, calls) => {
  const rowIds = new Set(calls.map((c) => c.rowId))
  const read = lines.filter((l) => isPersonVerdict(l.value)).map((l) => ({ l, rowId: eventTarget(l.value, calls, rowIds) }))
  const warnings = read.filter((r) => r.rowId === null)
    .map(({ l }) => ({ ref: `${ref}#L${l.n}`, reason: 'HAND_WITHOUT_CALL', detail: l.value.settles ?? l.value.caseKey }))
  const index = read.filter((r) => r.rowId !== null).reduce((map, { l, rowId }) => {
    const hand = handOf(l.value, l.n, ref)
    return new Map(map).set(rowId, map.has(rowId) ? later(map.get(rowId), hand) : hand)
  }, new Map())
  return { index, warnings }
}

// Own beats inherited, then the later when; on the same day the person's record wins.
const settlingOf = (executor, person) => {
  if (!executor || !person) return executor ?? person
  if (executor.inherited) return person
  return executor.record.when > person.record.when ? executor : person
}

/** Executor index and person index (Map rowId → hand) → Map rowId → { settling, executor }. */
export const combineHands = (executorIndex, personIndex) =>
  new Map([...new Set([...executorIndex.keys(), ...personIndex.keys()])].map((rowId) => {
    const executor = executorIndex.get(rowId) ?? null
    return [rowId, { settling: settlingOf(executor, personIndex.get(rowId) ?? null), executor }]
  }))
