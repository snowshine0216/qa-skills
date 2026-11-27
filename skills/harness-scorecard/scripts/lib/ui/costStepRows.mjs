// The step rows of a Cost by step view (SPEC-verify-areview-cost §4.1, §4.4). Pure. Per step name:
// runs, tokens, USD, its sources, AI time (aiMs) and wall time, in first-seen trace order (oldest run first), with
// "(between steps)" and then a record's "(not recorded)" last. A step marked shared is never summed here.
// With stages (an optional stageOf(skill, step) per function), each stage gets a header row
// (kind 'stage': a subtotal of its own steps, not a step) followed by its own step rows, so a step
// name in two stages (automation-review's render) stays two rows. Unknown nulls a sum, never 0, except USD (T43B,
// owner decision 4): like Spend, a row's USD is the sum over its known records, with usdCoverage = { k, n } records
// whose cost is known out of the row's records; it is null only when no record of the row has a known cost. A record
// is keyed by its row id (run.recordId), so the parts of one record in several stages are one record, as on the Spend.
import { BETWEEN_STEPS } from '../../../../../lib/task-metrics/ownCost.mjs'
import { NOT_RECORDED } from '../metrics/recordSteps.mjs'
import { sumOrNull } from './costStepsSession.mjs'

const sortedUnique = (values) => [...new Set(values)].sort()
const byStart = (a, b) => String(a.startedAt ?? '').localeCompare(String(b.startedAt ?? '')) || String(a.runDir).localeCompare(String(b.runDir))

const isKnown = (v) => Number.isFinite(v)

const recordOf = (e) => e.recordKey ?? e.runDir

// Spend's rule (taskCost.mjs): a record's cost is known only when every entry it has in the view is known, so a
// record split across stages (automation-review's analyze · hand · file) with one unknown part is unknown everywhere.
const knownRecords = (entries) => {
  const unknown = new Set(entries.filter((e) => !isKnown(e.usd)).map(recordOf))
  return new Set(entries.map(recordOf).filter((id) => !unknown.has(id)))
}

// The USD of the entries' known records and how many of their records that is (k of n).
const knownUsd = (entries, known) => {
  const ids = new Set(entries.map(recordOf))
  const paid = entries.filter((e) => known.has(recordOf(e))).map((e) => e.usd)
  const k = [...ids].filter((id) => known.has(id)).length
  return { usd: paid.length ? paid.reduce((a, b) => a + b, 0) : null, usdCoverage: { k, n: ids.size } }
}

// known: the view's known records (knownRecords over every entry of the view).
export const aggregate = (entries, known = knownRecords(entries)) => ({
  tokens: sumOrNull(entries.map((e) => e.tokens)), ...knownUsd(entries, known),
  usdSources: sortedUnique(entries.map((e) => e.usdSource).filter(Boolean)),
  wallMs: sumOrNull(entries.map((e) => e.wallMs)), aiMs: sumOrNull(entries.map((e) => e.aiMs ?? null)), gateWaitMs: sumOrNull(entries.map((e) => e.gateWaitMs)),
  // The distinct models and thinking efforts the entries ran on (SPEC defect-verify-auto-mode C6); [] = not recorded.
  models: sortedUnique(entries.map((e) => e.model).filter(Boolean)), efforts: sortedUnique(entries.map((e) => e.effort).filter(Boolean)),
})

const runCount = (entries) => new Set(entries.map((e) => e.runDir)).size

const entriesOf = (runs, stageOf) => [...runs].sort(byStart).flatMap((run) => run.steps
  .filter((s) => !s.shared)
  .map((step) => ({ ...step, runDir: run.runDir, key: run.key ?? null, recordKey: run.recordId ?? run.runKey ?? run.runDir, stage: stageOf ? stageOf(run.skill, step.name) : null })))

const TRAILING = Object.freeze([BETWEEN_STEPS, NOT_RECORDED])

// One row per Jira key of a step's entries (SPEC defect-verify-auto-mode C6), by key; a run with no key is its own row.
const byTicketKey = (a, b) => (a.key === null) - (b.key === null) || String(a.key).localeCompare(String(b.key), 'en', { numeric: true })
const ticketRows = (entries, known) => [...Map.groupBy(entries, (e) => e.key).entries()]
  .map(([key, own]) => ({ key, runs: runCount(own), ...aggregate(own, known) })).sort(byTicketKey)

const stepRows = (entries, known, byTicket = false) => {
  const names = [...new Set(entries.map((e) => e.name))]
  const inOrder = [...names.filter((n) => !TRAILING.includes(n)), ...TRAILING.filter((n) => names.includes(n))]
  return inOrder.map((name) => {
    const own = entries.filter((e) => e.name === name)
    const row = { name, kind: name === BETWEEN_STEPS ? 'between' : 'step', runs: runCount(own), ...aggregate(own, known) }
    return byTicket ? { ...row, tickets: ticketRows(own, known) } : row
  })
}

// runs: costSteps run views ({ skill, runDir, key, startedAt, steps }); byTicket: each step row also lists its tickets.
export const traceStepRows = (runs, { byTicket = false } = {}) => {
  const entries = entriesOf(runs, null)
  return stepRows(entries, knownRecords(entries), byTicket)
}

// stageOf(skill, step) → the stage name; stages: the stage order (any other stage follows, first seen).
export const stagedStepRows = (runs, { stageOf, stages = [] }) => {
  const entries = entriesOf(runs, stageOf)
  const known = knownRecords(entries)
  const byStage = Map.groupBy(entries, (e) => e.stage)
  const order = [...stages.filter((s) => byStage.has(s)), ...[...byStage.keys()].filter((s) => !stages.includes(s))]
  return order.flatMap((stage) => {
    const own = byStage.get(stage)
    const header = { name: stage, kind: 'stage', stage, runs: runCount(own), ...aggregate(own, known) }
    return [header, ...stepRows(own, known).map((row) => ({ ...row, stage }))]
  })
}
