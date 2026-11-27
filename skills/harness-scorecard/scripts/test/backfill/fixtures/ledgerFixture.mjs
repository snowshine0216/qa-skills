// Test helpers over ledgerRows.json: a trimmed copy of the 56 real ledger rows of the five backfill skills
// (fake session ids, real usd values) and stamps derived from them (session-usage facts.runs + run-cost runDir),
// so the chooser tests need no output/ receipts.
import { readFileSync } from 'node:fs'

const { rows } = JSON.parse(readFileSync(new URL('./ledgerRows.json', import.meta.url), 'utf8'))

export const LEDGER_ROWS = Object.freeze(rows)
export const sid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const rowsOfSessions = (...ns) => rows.filter((r) => ns.map(sid).includes(r.facts.sessionId))

const usageStamps = (row) => row.facts.runs.map((run) => ({
  skill: run.skill, runtime: row.facts.runtime, sessionId: row.facts.sessionId,
  startedAt: row.facts.firstStartedAt, endedAt: row.facts.lastEndedAt, runDir: run.runDir,
}))

const runCostStamp = (row) => ({
  skill: row.facts.skill, runtime: row.id.split(':')[1], sessionId: row.facts.sessionId,
  startedAt: row.facts.window.start, endedAt: row.facts.window.end, runDir: row.facts.runDir,
})

export const stampsOf = (list) => list.flatMap((r) => (r.lane === 'session-usage' ? usageStamps(r) : [runCostStamp(r)]))
