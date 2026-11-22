// One session's spend for one function, from its run-cost rows (SPEC-verify-areview-cost §3 rule 2,
// §4.8). Pure. A session with run-cost rows of the function pays it only Σ those runs' totals
// (priced or reported as on the row), plus the session's "(shared)" and "not recorded" parts when
// every run they cover is the function's. A part that also covers another function's run, and the
// totals of runs no function owns, are listed as sharedAcross (never counted, never dropped). The
// rest of the session (usage outside every run window) is never spend: listed as outside.
// No run-cost row of the function, no readable transcript, or parts that do not reconcile to the
// priced session total (facts.session.reconciled false) → null: the whole-session rule applies.
export const RUN_COST_LANE = 'run-cost'

const sessionKey = (runtime, sessionId) => `${runtime}\u0000${sessionId}`
const runtimeOfRow = (row) => row.id.split(':')[1] ?? null
const finiteOrNull = (v) => (Number.isFinite(v) ? v : null)
const sumOrNull = (values) => (values.some((v) => v === null) ? null : values.reduce((a, b) => a + b, 0))

// rows: ledger rows → Map(session key → its run-cost rows).
export const runCostBySession = (rows) => Map.groupBy(
  rows.filter((r) => r.lane === RUN_COST_LANE && r.facts?.sessionId),
  (r) => sessionKey(runtimeOfRow(r), r.facts.sessionId),
)

export const runRowsOf = (bySession, session) => bySession.get(sessionKey(session.facts.runtime, session.facts.sessionId)) ?? []

// A session part ({ usd, runs }) is the function's when every run it covers is; else it is foreign.
const partOf = (part, skillOfRun, own) => {
  const runs = part?.runs ?? []
  if (runs.length === 0) return { mine: 0, foreign: 0, hasForeign: false }
  const usd = finiteOrNull(part.usd)
  return runs.every((k) => own.has(skillOfRun.get(k))) ? { mine: usd, foreign: 0, hasForeign: false } : { mine: 0, foreign: usd, hasForeign: true }
}

const isPriced = (recorded, parts) => recorded.some((r) => r.facts.totals.usdSource !== 'reported') || parts.some((p) => p.mine !== 0)

// runRows: one session's run-cost rows; own: the function's run skills;
// owned: every function's run skills (a run of none is listed, never dropped).
export const splitSession = ({ runRows, own, owned }) => {
  const summary = runRows[0]?.facts.session
  const mine = runRows.filter((r) => own.has(r.facts.skill))
  if (mine.length === 0 || !summary?.transcriptFound || summary.reconciled === false) return null
  const skillOfRun = new Map(runRows.map((r) => [r.facts.runKey, r.facts.skill]))
  const parts = [partOf(summary.shared, skillOfRun, own), partOf(summary.notRecorded, skillOfRun, own)]
  const recorded = mine.filter((r) => r.facts.totals)
  const unowned = runRows.filter((r) => !owned.has(r.facts.skill) && r.facts.totals)
  return {
    runs: mine.length,
    costUsd: sumOrNull([...recorded.map((r) => finiteOrNull(r.facts.totals.usd)), ...parts.map((p) => p.mine)]),
    activeMs: recorded.length === mine.length ? sumOrNull(recorded.map((r) => finiteOrNull(r.facts.totals.wallMs))) : null,
    priced: isPriced(recorded, parts),
    across: {
      listed: parts.some((p) => p.hasForeign) || unowned.length > 0,
      costUsd: sumOrNull([...parts.map((p) => p.foreign), ...unowned.map((r) => finiteOrNull(r.facts.totals.usd))]),
    },
    outsideUsd: finiteOrNull(summary.restOfSession?.usd),
  }
}
