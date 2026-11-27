// Ledger usage rows keyed by session (design-backfill.md T34). Pure. Skill names are normalized as the
// stamps reader does (runSkillOf: rtt-verify → defect-verify, a --case fix folder → automation-review-fix),
// so a row stored before a rename matches the run it pays. Input rows are not mutated.
import { runSkillOf } from '../readers/usage/stamps.mjs'

export const usageKey = (runtime, sessionId) => `${runtime}:${sessionId}`

const runtimeOfRunCost = (row) => row.id.split(':')[1] ?? null

const normalizeSession = (row) => ({
  ...row,
  facts: { ...row.facts, runs: (row.facts.runs ?? []).map((run) => ({ ...run, skill: runSkillOf(run.skill, run.runDir) })) },
})

const normalizeRunCost = (row) => ({ ...row, facts: { ...row.facts, skill: runSkillOf(row.facts.skill, row.facts.runDir) } })

/** rows → { sessions: Map key → session-usage row, runCosts: Map key → run-cost rows[] }; key = runtime:sessionId. */
export const indexUsageRows = (rows) => {
  const sessionRows = rows.filter((r) => r.lane === 'session-usage' && r.facts?.sessionId).map(normalizeSession)
  const runCostRows = rows.filter((r) => r.lane === 'run-cost' && r.facts?.sessionId).map(normalizeRunCost)
  return {
    sessions: new Map(sessionRows.map((r) => [usageKey(r.facts.runtime, r.facts.sessionId), r])),
    runCosts: Map.groupBy(runCostRows, (r) => usageKey(runtimeOfRunCost(r), r.facts.sessionId)),
  }
}
