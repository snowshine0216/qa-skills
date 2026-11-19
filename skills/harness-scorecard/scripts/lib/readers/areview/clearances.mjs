// Clearance Outcomes → `clearance` lane rows (SPEC-scorecard-areview §2, T20). Pure.
// One row per call: the id is the scorecard row id of the call the event names. A Grok call's
// value.call is its ledger row id already (settles null); an areview call's value.call is its
// caseId, mapped to the areview row id the reader builds (rowIdOfCaseId). The row date is the review
// date of the run that saw the pass, so "observed after the call" is a date comparison. Every
// attribution is kept: which ones settle or suspend a call is the metrics' business. An IMAGE call's
// value.baseline (T22b, SPEC-outcomes "Baseline updated") is kept as is when the event has it.
import { parseCaseKey, parseRunId, runIdOfCaseId } from '../../../../../../lib/qa-review/index.mjs'
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { rowIdOfCaseId } from './hands.mjs'

const GROK_ROW = /^pipeline-tc:/
const VALUE_KEYS = ['failRun', 'passRun', 'failBuild', 'passBuild', 'failCommit', 'passCommit', 'specChanged', 'productVersion']

/** The called row: { callRowId, callOrigin } or null when value.call names no row. */
const callOf = (call) => {
  if (runIdOfCaseId(call) !== null) {
    const id = rowIdOfCaseId(call)
    return id ? { callRowId: id, callOrigin: 'areview' } : null
  }
  return GROK_ROW.test(call) ? { callRowId: call, callOrigin: 'grok' } : null
}

const rowOf = (o, called, ref, readAt) => {
  const key = parseCaseKey(o.caseKey)
  return {
    id: rowId('clearance', called.callRowId), lane: 'clearance',
    date: parseRunId(o.value.passRun)?.reviewDate ?? String(o.observedAt).slice(0, 10),
    project: null, view: null, job: key?.job ?? null, model: null,
    facts: {
      ...called, call: o.value.call, caseKey: o.caseKey, tc: key?.tcId ?? null,
      callClass: o.value.callClass ?? null, attribution: o.value.attribution ?? null,
      ...Object.fromEntries(VALUE_KEYS.map((k) => [k, o.value[k] ?? null])),
      ...(o.value.baseline ? { baseline: o.value.baseline } : {}),
      observedAt: o.observedAt,
    },
    source: { kind: 'areview-outcome', ref, hash: null, readAt },
  }
}

const later = (a, b) => (String(b.facts.observedAt) > String(a.facts.observedAt) ? b : a)

/** Valid outcome lines [{ n, value }] of file `ref` → { rows, warnings }. */
export const clearanceRows = (lines, ref, readAt) => {
  const read = lines.filter((l) => l.value?.event === 'clearance').map((l) => ({ l, called: callOf(l.value.value?.call) }))
  const warnings = read.filter((r) => r.called === null)
    .map(({ l }) => ({ ref: `${ref}#L${l.n}`, reason: 'CLEARANCE_WITHOUT_CALL', detail: l.value.value?.call ?? null }))
  const byId = read.filter((r) => r.called !== null).map(({ l, called }) => rowOf(l.value, called, `${ref}#L${l.n}`, readAt))
    .reduce((m, row) => new Map(m).set(row.id, m.has(row.id) ? later(m.get(row.id), row) : row), new Map())
  return { rows: [...byId.values()], warnings }
}
