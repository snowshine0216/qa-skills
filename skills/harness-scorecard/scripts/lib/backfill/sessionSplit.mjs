// One session's spend for one function, from its run-cost rows (SPEC-verify-areview-cost §3 rule 2,
// §4.8). Pure. A session with run-cost rows of the function pays it only Σ those runs' totals
// (priced or reported as on the row), plus each session part (a shared overlap group, a not-recorded
// run's usage: sessionParts.mjs) whose runs are all the function's. A part that touches the
// function's runs but also another function's, and the totals of runs no function owns, are listed
// as sharedAcross (never counted, never dropped); each listed part carries its id, so a page summing
// several functions counts it once. The rest of the session (usage outside every run window) is
// never spend: listed as outside. Active time is Σ the runs' AI time (totals.aiMs: transcript active
// intervals, never the window's wall time) plus the paid parts' aiMs; tokens add up the same way.
// A value missing on any counted run or part (a row collected before it existed) is unknown: null.
// No run-cost row of the function, no readable transcript, or parts that do not reconcile to the
// priced session total (facts.session.reconciled false) → null: the whole-session rule applies.
import { addTokens, zeroTokens } from '../../../../../lib/run-trace/usage/usageCost.mjs'
import { notRecordedPartsOf, partClass, sharedPartsOf } from './sessionParts.mjs'

export const RUN_COST_LANE = 'run-cost'

const sessionKey = (runtime, sessionId) => `${runtime}\u0000${sessionId}`
const runtimeOfRow = (row) => row.id.split(':')[1] ?? null
const finiteOrNull = (v) => (Number.isFinite(v) ? v : null)
const sumOrNull = (values) => (values.some((v) => v === null) ? null : values.reduce((a, b) => a + b, 0))
const TOKEN_KEYS = ['input', 'output', 'cacheRead', 'cacheCreation']
const tokensOrNull = (t) => (t && TOKEN_KEYS.every((k) => Number.isFinite(t[k])) ? t : null)
const sumTokens = (list) => (list.some((t) => t === null) ? null : list.reduce((a, b) => addTokens(a, b), zeroTokens()))

// rows: ledger rows → Map(session key → its run-cost rows).
export const runCostBySession = (rows) => Map.groupBy(
  rows.filter((r) => r.lane === RUN_COST_LANE && r.facts?.sessionId),
  (r) => sessionKey(runtimeOfRow(r), r.facts.sessionId),
)

export const runRowsOf = (bySession, session) => bySession.get(sessionKey(session.facts.runtime, session.facts.sessionId)) ?? []

const isPriced = (recorded, paid) => recorded.some((r) => r.facts.totals.usdSource !== 'reported') || paid.some((p) => p.usd !== 0)

const partView = (p) => ({ id: p.id, usd: finiteOrNull(p.usd), tokens: tokensOrNull(p.tokens), aiMs: finiteOrNull(p.aiMs) })

// → { paid, listed }: the session parts the function pays and the ones it lists, as { id, usd, tokens, aiMs }.
const partsFor = (summary, ctx) => {
  const parts = [...sharedPartsOf(summary), ...notRecordedPartsOf(summary)].map((p) => ({ ...p, cls: partClass(p, ctx) }))
  return { paid: parts.filter((p) => p.cls === 'mine').map(partView), listed: parts.filter((p) => p.cls === 'listed').map(partView) }
}

// runRows: one session's run-cost rows; own: the function's run skills;
// owned: every function's run skills (a run of none is listed, never dropped).
export const splitSession = ({ runRows, own, owned }) => {
  const summary = runRows[0]?.facts.session
  const mine = runRows.filter((r) => own.has(r.facts.skill))
  if (mine.length === 0 || !summary?.transcriptFound || summary.reconciled === false) return null
  const skillOf = new Map(runRows.map((r) => [r.facts.runKey, r.facts.skill]))
  const { paid, listed } = partsFor(summary, { skillOf, own, owned })
  const recorded = mine.filter((r) => r.facts.totals)
  const unowned = runRows.filter((r) => !owned.has(r.facts.skill) && r.facts.totals)
  return {
    runs: mine.length,
    costUsd: sumOrNull([...recorded.map((r) => finiteOrNull(r.facts.totals.usd)), ...paid.map((p) => p.usd)]),
    activeMs: sumOrNull([...recorded.map((r) => finiteOrNull(r.facts.totals.aiMs)), ...paid.map((p) => p.aiMs)]),
    tokens: sumTokens([...recorded.map((r) => tokensOrNull(r.facts.totals.tokens)), ...paid.map((p) => p.tokens)]),
    priced: isPriced(recorded, paid),
    paidParts: paid,
    across: {
      listed: listed.length > 0 || unowned.length > 0,
      costUsd: sumOrNull([...listed.map((p) => p.usd), ...unowned.map((r) => finiteOrNull(r.facts.totals.usd))]),
      parts: listed,
    },
    outsideUsd: finiteOrNull(summary.restOfSession?.usd),
  }
}
