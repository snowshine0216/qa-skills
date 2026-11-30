// Rendered automation-review runs → pipeline-tc ledger rows with origin 'areview'. Pure.
// One row per summary case: the summary entry is the first call (the scored triage); the public
// case file adds the decision facts and completeness; local hand results and clearance outcomes
// add what happened later. The hand facts are the settling verdict (the executor's hand file or a
// person-recorded one, handBy says which); executorHand keeps the executor's own verdict and run
// (null without a hand file), which the areviewhand.* metrics and the hand session's cost read. Two runs on one review date share row ids: the earlier run is the call
// (first occurrence wins), and a later run that calls the TC differently is a warning.
import { areviewRowIdOf } from './hands.mjs'
import { clearanceFacts, decisionFacts, handFacts, triageOf, visualComplete } from './facts.mjs'

const runOrder = (a, b) => a.profile.localeCompare(b.profile) || a.run.reviewDate.localeCompare(b.run.reviewDate) || a.run.n - b.run.n

const valueOf = (field) => (field && Object.hasOwn(field, 'value') ? field.value : null)

const caseFacts = (read) => {
  if (!read?.kase) return { fieldsComplete: null, unresolvedFields: null, visualComplete: null, spec: null, platformVersion: null }
  return {
    platformVersion: valueOf(read.kase.server?.libraryVersion), tcName: valueOf(read.kase.title),
    fieldsComplete: read.unresolved.length === 0, unresolvedFields: [...read.unresolved],
    visualComplete: visualComplete(read.kase), spec: valueOf(read.kase.spec),
  }
}

const rowOf = ({ run, entry, read, hand, outcomes, readAt, id }) => ({
  id, lane: 'pipeline-tc', date: run.run.reviewDate, project: null, view: read?.kase?.source ?? null, job: entry.job, model: null,
  facts: {
    origin: 'areview', tc: entry.tcId, caseId: entry.caseId, runId: run.runId, card: entry.card,
    triage: triageOf(entry.class), knownRef: entry.knownRef ?? null, handTo: entry.handTo ?? null,
    build: entry.build ?? null, inSummary: true,
    ...caseFacts(read),
    ...decisionFacts(entry.decidedBy, read?.kase?.decision ?? null),
    ...handFacts(hand?.settling?.record ?? null, hand?.settling ? hand.settling.inherited : null),
    handBy: hand?.settling?.by ?? null,
    executorHand: hand?.executor ? { ...handFacts(hand.executor.record, hand.executor.inherited), runId: hand.executor.runId } : null,
    clearance: clearanceFacts(entry.caseId, outcomes),
  },
  source: { kind: 'areview-case', ref: `${read.ref}#${entry.card}`, hash: read.hash ?? null, readAt },
})

const conflict = (held, row) => (held.facts.triage === row.facts.triage ? []
  : [{ ref: row.source.ref, reason: 'DUPLICATE_TC_CONFLICT', detail: row.facts.tc, expected: held.facts.triage, actual: row.facts.triage }])

const runRows = (run, hands, outcomes, readAt) => {
  const reads = new Map(run.cases.map((c) => [c.caseId, c]))
  return run.summary.summary.cases
    .map((entry) => ({ entry, id: areviewRowIdOf(run.profile, run.run.reviewDate, entry.job, entry.tcId) }))
    .filter(({ id }) => id !== null)
    .map(({ entry, id }) => rowOf({ run, entry, read: reads.get(entry.caseId), hand: hands.get(id), outcomes, readAt, id }))
}

const countBy = (items, keyOf) => items.reduce((acc, item) => ({ ...acc, [keyOf(item)]: (acc[keyOf(item)] ?? 0) + 1 }), {})

/** runs, Map rowId → { settling, executor }, valid outcomes → { rows, warnings, perRun: { runId: row count } } */
export const buildRows = (runs, hands, outcomes, readAt) => {
  const candidates = runs.filter((r) => r.summary?.summary).toSorted(runOrder).flatMap((run) => runRows(run, hands, outcomes, readAt))
  const groups = [...Map.groupBy(candidates, (row) => row.id).values()]
  const rows = groups.map(([held]) => held)
  return {
    rows,
    warnings: groups.flatMap(([held, ...later]) => later.flatMap((row) => conflict(held, row))),
    perRun: countBy(rows, (row) => row.facts.runId),
  }
}
