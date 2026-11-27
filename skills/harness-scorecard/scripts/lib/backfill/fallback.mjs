// Transcript fallback (coordinator revision of design decision 2). Pure. A transcript-priced run whose records differ
// from the ledger split of its own sessions (the chooser run without transcripts) by more than TRANSCRIPT_ABORT_USD
// is not aborted: it is rebuilt from the ledger exactly as that ledger-only run would be (the skill's builder record
// with the ledger overlay), and a warn check TRANSCRIPT_FALLBACK names it. Example: a plan's transcript round ends
// at the owner-review close while the stamp and the ledger window run on, so the tail is in no transcript record.
// Within the limit the run stays transcript (reconcile.mjs warns TRANSCRIPT_DIFFERS); a run with no ledger row at
// all stays records only.
import { TRANSCRIPT_ABORT_USD, isRecordsOnly } from './reconcile.mjs'

const usdOf = (v) => (Number.isFinite(v) ? v : 0)
const sum = (values) => values.reduce((a, b) => a + usdOf(b), 0)

const fallbackOf = (ledgerOnly) => ([runDir, list]) => {
  const ledgerRun = ledgerOnly.runs.find((r) => r.runDir === runDir)
  if (isRecordsOnly(ledgerRun)) return []
  const transcriptUsd = sum(list.map((i) => i.record?.llm_cost_usd))
  const ledgerUsd = sum(ledgerRun.attempts.map((a) => a.usd))
  const diff = transcriptUsd - ledgerUsd
  if (Math.abs(diff) <= TRANSCRIPT_ABORT_USD) return []
  return [{ skill: list[0].skill, runDir, transcriptUsd, ledgerUsd, reason: `transcript records differ from the ledger split by ${diff.toFixed(6)} (> ${TRANSCRIPT_ABORT_USD})` }]
}

/** { items (assembleItems), ledgerOnly (chooseCosts without transcripts) } → [{ skill, runDir, transcriptUsd, ledgerUsd, reason }]. */
export const transcriptFallbacks = ({ items, ledgerOnly }) =>
  [...Map.groupBy(items.filter((i) => i.kind === 'transcript'), (i) => i.runDir)].flatMap(fallbackOf(ledgerOnly))

/** chosen, ledgerOnly, fallbacks → a new chosen whose fallen runs are the ledger-only chosen runs. */
export const withFallbacks = (chosen, ledgerOnly, fallbacks) => {
  const fallen = new Set(fallbacks.map((f) => f.runDir))
  return { ...chosen, runs: chosen.runs.map((run) => (fallen.has(run.runDir) ? ledgerOnly.runs.find((r) => r.runDir === run.runDir) : run)) }
}

/** fallbacks → one warn check each, with both amounts. */
export const fallbackChecks = (fallbacks) => fallbacks.map((f) => ({ level: 'warn', code: 'TRANSCRIPT_FALLBACK', ...f, diff: f.transcriptUsd - f.ledgerUsd }))
