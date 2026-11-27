// The backfill report (design-backfill.md T35). Pure. summarize gathers one JSON-able result (no record bodies);
// renderMarkdown prints it: outcome, per-skill reconciliation (with the T0 column), checks, per-run records with
// their targets relative to output/, the shared_session units, problems, and the stamps that were never costed.
import { isBlocking } from './assemble.mjs'
import { fallbackChecks } from './fallback.mjs'

const usd4 = (v) => (Number.isFinite(v) ? v.toFixed(4) : '—')
const usd6 = (v) => (Number.isFinite(v) ? v.toFixed(6) : '—')
const sum = (values) => values.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
const cells = (list) => `| ${list.join(' | ')} |`
const orDash = (list) => (list.length ? list.join('; ') : '—')

const pricedSum = (plans) => {
  const costs = plans.map((p) => p.record.llm_cost_usd).filter(Number.isFinite)
  return costs.length ? sum(costs) : null
}

const recordRow = (p) => ({ taskId: p.record.task_id, target: p.target, status: p.status, usd: p.record.llm_cost_usd })

const runRow = (plans, problems) => (run) => {
  const own = plans.filter((p) => p.runDir === run.runDir && p.kind !== 'shared')
  return {
    skill: run.skill, runDir: run.runDir, source: run.source, usd: pricedSum(own),
    records: own.map(recordRow), problems: problems.filter((p) => p.runDir === run.runDir).map((p) => p.code),
  }
}

const sharedRow = (plans) => (unit) => {
  const plan = plans.find((p) => p.kind === 'shared' && p.record.task_id === unit.taskId)
  return { taskId: unit.taskId, skill: unit.skill, usd: unit.usd, hostRunDir: unit.hostRunDir, runDirs: unit.runDirs, target: plan?.target ?? null, status: plan?.status ?? null }
}

/** The pieces of one backfill run → its JSON-able result. */
export const summarize = ({ mode, chosen, plans, problems, reconciliation, t0 = null, fallbacks = [], inventory, skills, written = [] }) => {
  const keep = (x) => skills.includes(x.skill)
  const checks = [...fallbackChecks(fallbacks), ...reconciliation.checks, ...(t0?.checks ?? [])]
  return {
    mode, skills, aborted: checks.some((c) => c.level === 'abort') || problems.some(isBlocking),
    reconciliation: reconciliation.skills, t0, checks,
    runs: chosen.runs.filter(keep).map(runRow(plans, problems)), shared: chosen.shared.filter(keep).map(sharedRow(plans)),
    problems, quarantine: inventory.quarantine ?? [], unstamped: inventory.unstamped ?? [], written, writeError: null,
  }
}

const t0Cell = (t0, skill) => {
  const column = t0?.columns?.[skill]
  return column ? `${usd4(column.value)} (${column.metricId}, ${column.note})` : '—'
}

const skillTable = (result) => [
  cells(['Skill', 'Ledger records', 'Ledger reference', 'Ledger diff', 'Transcript records', 'Transcript reference', 'Transcript diff', 'Records only', 'Rest of session (excluded)', 'Reported − priced', 'T0']),
  cells(Array(11).fill('---')),
  ...result.reconciliation.map((s) => cells([
    s.skill, usd4(s.ledgerRecords), usd4(s.ledgerReference), usd6(s.ledgerDiff), usd4(s.transcriptRecords), usd4(s.transcriptReference),
    usd6(s.transcriptDiff), usd4(s.recordsOnly), usd4(s.restOfSession), usd4(s.reportedMinusPriced), t0Cell(result.t0, s.skill),
  ])),
]

const t0Totals = (t0) => (t0?.totals ?? []).map((t) => `- ${t.metricId} (${t.skills.join(' + ')}): records ${usd4(t.records)}, T0 ${usd4(t.t0)}, diff ${usd6(t.diff)}, ${t.state}${t.note ? ` (${t.note})` : ''}`)

const t0Note = (t0) => (t0?.laterSessions?.length
  ? [`T0 snapshot (asOf ${t0.asOf}) predates ledger rows of ${t0.laterSessions.length} session(s) written later: ${t0.laterSessions.join(', ')}`]
  : [])

const checkLine = (c) => (c.code === 'TRANSCRIPT_FALLBACK'
  ? `- ${c.level} ${c.code} ${c.runDir}: transcript ${usd4(c.transcriptUsd)}, ledger ${usd4(c.ledgerUsd)} → ledger source (${c.reason})`
  : `- ${c.level} ${c.code} ${c.skill ?? c.metricId}: ${usd6(c.diff)}`)

const WRITES = new Set(['write', 'unchanged'])
const runTable = (runs) => [
  cells(['Skill', 'Run', 'Source', 'USD', 'Records to write', 'Skipped', 'Problems']), cells(Array(7).fill('---')),
  ...runs.map((r) => cells([
    r.skill, r.runDir, r.source, usd4(r.usd),
    orDash(r.records.filter((x) => WRITES.has(x.status)).map((x) => `${x.taskId} → ${x.target}${x.status === 'unchanged' ? ' (unchanged)' : ''}`)),
    orDash(r.records.filter((x) => !WRITES.has(x.status)).map((x) => `${x.taskId} (${x.status})`)), orDash(r.problems),
  ])),
]

const sharedTable = (shared) => [
  cells(['Task id', 'Skill', 'USD', 'Host', 'Runs', 'Status']), cells(Array(6).fill('---')),
  ...shared.map((u) => cells([u.taskId, u.skill, usd4(u.usd), u.hostRunDir, u.runDirs.join('; '), u.status ?? '—'])),
]

const problemLine = (p) => `- ${p.code} ${p.runDir}${p.detail ? `: ${p.detail}` : ''}${isBlocking(p) ? ' (blocking)' : ''}`

const outcomeOf = (result) => {
  if (result.writeError) return `WRITE FAILED after ${result.written.length} write(s): ${result.writeError}`
  return result.aborted ? 'ABORTED (nothing written)' : 'ok'
}

const writtenLines = (result) => (result.written.length ? ['## Written', '', ...result.written.map((p) => `- ${p}`), ''] : [])

const heading = (result) => (result.mode === 'write' ? 'write' : 'dry run (nothing written)')

/** result (summarize) → markdown. */
export const renderMarkdown = (result) => [
  `# Task-metrics backfill — ${heading(result)}`, '',
  `Outcome: ${outcomeOf(result)} · skills: ${result.skills.join(', ')} · written: ${result.written.length}`, '',
  ...writtenLines(result),
  '## Reconciliation', '', ...skillTable(result), '', ...t0Totals(result.t0), ...t0Note(result.t0),
  '', '## Checks', '', ...(result.checks.length ? result.checks.map(checkLine) : ['- none']),
  '', '## Runs', '', ...runTable(result.runs),
  '', '## Shared sessions', '', ...sharedTable(result.shared),
  '', '## Problems', '', ...(result.problems.length ? result.problems.map(problemLine) : ['- none']),
  '', '## Never costed', '',
  `Unstamped run folders (never costed, never touched): ${orDash(result.unstamped)}`,
  ...result.quarantine.map((q) => `- ${q.ref}: ${q.reason} ${q.detail}`),
  '',
].join('\n')
