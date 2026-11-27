// The backfill's reconciliation (design-backfill.md T35, decision 2). Pure. Per skill the reference is what the
// scorecard pays that skill today: Σ facts.costUsd over skillSessionRows(rows, skill) (metrics/skillSessions.mjs:
// a session with the skill's run-cost rows counts only its split, sessionSplit.mjs, never the rest of the session),
// for the sessions that stamped the skill, on or after RECEIPTS_SINCE, with a USD value (hasSessionUsd). These are
// the amounts metrics/totals.mjs adds for a function. Transcript-priced runs are compared with the ledger split of
// their own sessions (the chooser run without transcripts): a difference above SUM_TOLERANCE warns, above
// TRANSCRIPT_ABORT_USD aborts (a safety net: a run that far off has already fallen back to the ledger, fallback.mjs). Everything ledger-derived must equal the rest of the reference within SUM_TOLERANCE.
// A transcript run with no ledger row at all is "records only", outside the reference.
import { SUM_TOLERANCE } from '../../../../../lib/task-metrics/schema.mjs'
import { RECEIPTS_SINCE } from '../metrics/costSkills.mjs'
import { hasSessionUsd } from '../metrics/sessionSpend.mjs'
import { skillSessionRows } from '../metrics/skillSessions.mjs'
import { runSkillOf } from '../readers/usage/stamps.mjs'
import { usageKey } from './usageIndex.mjs'

export const TRANSCRIPT_ABORT_USD = 0.01

const sum = (values) => values.reduce((a, b) => a + b, 0)
const usdOf = (value) => (Number.isFinite(value) ? value : 0)
const costOf = (item) => usdOf(item.record?.llm_cost_usd)
const stampsSkill = (session, skill) => (session.facts.runs ?? []).some((r) => runSkillOf(r.skill, r.runDir) === skill)

/** ledger rows, skill → the USD the scorecard pays that skill today (its ledger split). */
export const scorecardSkillSpend = (rows, skill) => sum(skillSessionRows(rows, skill)
  .filter((s) => (s.date ?? '') >= RECEIPTS_SINCE && stampsSkill(s, skill) && hasSessionUsd(s.facts))
  .map((s) => s.facts.costUsd))

/** ledger-only chosen run (or undefined) → true when none of its sessions has a ledger row. */
export const isRecordsOnly = (ledgerRun) => !ledgerRun || ledgerRun.attempts.every((a) => a.from === null)

// Transcript items grouped per run: records cost, and the ledger split of the same sessions.
const transcriptRunsOf = (items, ledgerOnly) => [...Map.groupBy(items, (i) => i.runDir)].map(([runDir, list]) => {
  const ledgerRun = ledgerOnly.runs.find((r) => r.runDir === runDir)
  return { records: sum(list.map(costOf)), reference: sum((ledgerRun?.attempts ?? []).map((a) => usdOf(a.usd))), recordsOnly: isRecordsOnly(ledgerRun) }
})

// Session key → the skill of the runs it was stamped on, for the excluded parts.
const sessionSkills = (ledgerOnly) => new Map(ledgerOnly.runs.flatMap((run) => run.attempts.map((a) => [usageKey(a.runtime, a.sessionId), run.skill])))

const excludedOf = (ledgerOnly, skill, kind) => {
  const skillOf = sessionSkills(ledgerOnly)
  return sum(ledgerOnly.excluded.filter((e) => e.kind === kind && skillOf.get(usageKey(e.runtime, e.sessionId)) === skill).map((e) => e.usd))
}

const skillRow = ({ skill, rows, items, ledgerOnly }) => {
  const own = items.filter((i) => i.skill === skill)
  const transcript = transcriptRunsOf(own.filter((i) => i.kind === 'transcript'), ledgerOnly)
  const checked = transcript.filter((t) => !t.recordsOnly)
  const reference = scorecardSkillSpend(rows, skill)
  const transcriptReference = sum(checked.map((t) => t.reference))
  const transcriptRecords = sum(checked.map((t) => t.records))
  const ledgerRecords = sum(own.filter((i) => i.kind !== 'transcript').map(costOf))
  const ledgerReference = reference - transcriptReference
  return {
    skill, reference, ledgerRecords, ledgerReference, ledgerDiff: ledgerRecords - ledgerReference,
    transcriptRecords, transcriptReference, transcriptDiff: transcriptRecords - transcriptReference,
    recordsOnly: sum(transcript.filter((t) => t.recordsOnly).map((t) => t.records)),
    restOfSession: excludedOf(ledgerOnly, skill, 'rest-of-session'), reportedMinusPriced: excludedOf(ledgerOnly, skill, 'reported-minus-priced'),
  }
}

const checksOf = (row) => {
  const ledger = Math.abs(row.ledgerDiff) > SUM_TOLERANCE ? [{ level: 'abort', code: 'LEDGER_MISMATCH', skill: row.skill, diff: row.ledgerDiff }] : []
  const gap = Math.abs(row.transcriptDiff)
  if (gap > TRANSCRIPT_ABORT_USD) return [...ledger, { level: 'abort', code: 'TRANSCRIPT_MISMATCH', skill: row.skill, diff: row.transcriptDiff }]
  return gap > SUM_TOLERANCE ? [...ledger, { level: 'warn', code: 'TRANSCRIPT_DIFFERS', skill: row.skill, diff: row.transcriptDiff }] : ledger
}

/** { skills, rows (ledger), items ([{ skill, runDir, kind, record }]), ledgerOnly (chooseCosts without transcripts) } → { skills, checks }. */
export const reconcile = ({ skills, rows, items, ledgerOnly }) => {
  const skillRows = skills.map((skill) => skillRow({ skill, rows, items, ledgerOnly }))
  return { skills: skillRows, checks: skillRows.flatMap(checksOf) }
}
