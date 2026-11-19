// Open calls (SPEC-outcomes "Clearance attribution"). Pure.
// An open call is an earlier first call on a TC (this skill's, or Grok's from the scorecard ledger)
// classed POSSIBLE PROD, SCRIPT, IMAGE or ENV (the judged classes; KNOWN and NOT ASSESSED are no
// claim a pass can test), at most 30 days old, that nothing has settled yet. Settled (settledBy):
//   clearance  an Outcome clearance on the call with attribution test-changed-only
//   hand       a conclusive hand-verdict Outcome naming the call (settles), or naming none and
//              dated on/after it, when it is the TC's latest call on or before the verdict
//   owner      an owner `verdict` correction (scorecard corrections.jsonl) on the call's row id
//   ledger     a Grok row whose hand verdict is product / hand-pass, or that is marked known
// Call shape: { origin, id, runId, caseKey, job, tcId, reviewDate, class, build, spec, paths,
//   commit, libraryVersion } (unknown = null); a Grok call also carries ledgerSettled.
import { caseKey, isValidTcId, parseRunId } from '../../../../../lib/qa-review/index.mjs'
import { isConclusive } from '../rules/hand.mjs'
import { rowId } from '../../../../harness-scorecard/scripts/lib/ledger/rowId.mjs'
import { daysBetween } from '../rules/dates.mjs'

export const OPEN_CALL_MAX_DAYS = 30
export const OPEN_CALL_CLASSES = Object.freeze(['POSSIBLE PROD', 'SCRIPT', 'IMAGE', 'ENV'])
const TRIAGE_CLASS = Object.freeze({ 'possible-prod': 'POSSIBLE PROD', script: 'SCRIPT', image: 'IMAGE', env: 'ENV' })
const LEDGER_SETTLING_HAND = Object.freeze(['product', 'hand-pass'])
const GROK_ADAPTER = 'wdio-jenkins'

/** A ledger row → a Grok call, or null when it is not a Grok first call on a TC of a known job. */
export const grokCallOf = (row) => {
  const f = row?.facts ?? {}
  const cls = TRIAGE_CLASS[f.triage]
  if (row?.lane !== 'pipeline-tc' || row.retired || (f.origin ?? 'grok') !== 'grok' || !cls) return null
  if (typeof row.job !== 'string' || row.job === '' || !isValidTcId(f.tc)) return null
  return {
    origin: 'grok', id: row.id, runId: null, caseKey: caseKey(GROK_ADAPTER, row.job, f.tc), job: row.job, tcId: f.tc,
    reviewDate: row.date, class: cls, build: Number.isInteger(f.build) ? f.build : null,
    spec: typeof f.spec === 'string' && f.spec !== '' ? f.spec : null, paths: null, commit: null, libraryVersion: null,
    ledgerSettled: LEDGER_SETTLING_HAND.includes(f.hand) || f.known === true,
  }
}

/** The scorecard row id an areview call gets (SPEC-scorecard-areview §1), or null. */
export const areviewRowId = (call) => {
  const run = parseRunId(call.runId)
  if (!run) return null
  try {
    return rowId('pipeline-tc', 'areview', run.profile, run.reviewDate, call.job, call.tcId)
  } catch {
    return null
  }
}

const rowIdOf = (call) => (call.origin === 'grok' ? call.id : areviewRowId(call))

const clearanceSettled = (call, outcomes) =>
  outcomes.some((o) => o.event === 'clearance' && o.value?.call === call.id && o.value?.attribution === 'test-changed-only')

// The call an unnamed hand verdict settles: the TC's latest call reviewed on or before it.
const latestBefore = (calls, call, when) =>
  calls.filter((c) => c.caseKey === call.caseKey && c.reviewDate <= when).toSorted((a, b) => (a.reviewDate < b.reviewDate ? 1 : -1))[0]

const handSettled = (call, calls, outcomes) => outcomes.some((o) => {
  if (o.event !== 'hand-verdict' || o.caseKey !== call.caseKey || !isConclusive(o.value?.verdict)) return false
  if (o.settles) return o.settles === call.id
  const when = o.value.when ?? String(o.observedAt ?? '').slice(0, 10)
  return latestBefore(calls, call, when)?.id === call.id
})

const ownerSettled = (call, corrections) => {
  const id = rowIdOf(call)
  return id !== null && corrections.some((c) => c.rowId === id && c.field === 'verdict')
}

/** 'clearance' | 'hand' | 'owner' | 'ledger' | null. */
export const settledBy = (call, { calls = [], outcomes = [], corrections = [] }) => {
  if (clearanceSettled(call, outcomes)) return 'clearance'
  if (handSettled(call, calls, outcomes)) return 'hand'
  if (ownerSettled(call, corrections)) return 'owner'
  return call.ledgerSettled ? 'ledger' : null
}

const inWindow = (asOf, maxDays) => (call) => {
  const age = daysBetween(call.reviewDate, asOf)
  return age !== null && age >= 0 && age <= maxDays
}

/** Open calls of every origin, sorted by id. */
export const openCallsFrom = ({ areview = [], grok = [], outcomes = [], corrections = [], asOf, maxDays = OPEN_CALL_MAX_DAYS }) => {
  const calls = [...areview, ...grok].filter((c) => OPEN_CALL_CLASSES.includes(c.class)).filter(inWindow(asOf, maxDays))
  return calls.filter((c) => settledBy(c, { calls, outcomes, corrections }) === null).toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
