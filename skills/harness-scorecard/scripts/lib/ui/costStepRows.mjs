// The step rows of a Cost by step view (SPEC-verify-areview-cost §4.1, §4.4). Pure. Per step name:
// runs, tokens, USD, its sources, AI time (aiMs) and wall time, in first-seen trace order (oldest run first), with
// "(between steps)" and then a record's "(not recorded)" last. A step marked shared is never summed here.
// With stages (an optional stageOf(skill, step) per function), each stage gets a header row
// (kind 'stage': a subtotal of its own steps, not a step) followed by its own step rows, so a step
// name in two stages (automation-review's render) stays two rows. Unknown nulls a sum, never 0, except USD (T43B,
// owner decision 4): like Spend, a row's USD is the sum of the known ones, with usdCoverage = { k, n } records whose
// cost is known out of the row's records; it is null only when no record of the row has a known cost.
import { BETWEEN_STEPS } from '../../../../../lib/task-metrics/ownCost.mjs'
import { NOT_RECORDED } from '../metrics/recordSteps.mjs'
import { sumOrNull } from './costStepsSession.mjs'

const sortedUnique = (values) => [...new Set(values)].sort()
const byStart = (a, b) => String(a.startedAt ?? '').localeCompare(String(b.startedAt ?? '')) || String(a.runDir).localeCompare(String(b.runDir))

const isKnown = (v) => Number.isFinite(v)

// The known USD of the entries and how many of their records it covers (a record's step costs are all known or all null).
const knownUsd = (entries) => {
  const known = entries.map((e) => e.usd).filter(isKnown)
  const byRecord = [...Map.groupBy(entries, (e) => e.recordKey ?? e.runDir).values()]
  const k = byRecord.filter((own) => own.every((e) => isKnown(e.usd))).length
  return { usd: known.length ? known.reduce((a, b) => a + b, 0) : null, usdCoverage: { k, n: byRecord.length } }
}

export const aggregate = (entries) => ({
  tokens: sumOrNull(entries.map((e) => e.tokens)), ...knownUsd(entries),
  usdSources: sortedUnique(entries.map((e) => e.usdSource).filter(Boolean)),
  wallMs: sumOrNull(entries.map((e) => e.wallMs)), aiMs: sumOrNull(entries.map((e) => e.aiMs ?? null)), gateWaitMs: sumOrNull(entries.map((e) => e.gateWaitMs)),
})

const runCount = (entries) => new Set(entries.map((e) => e.runDir)).size

const entriesOf = (runs, stageOf) => [...runs].sort(byStart).flatMap((run) => run.steps
  .filter((s) => !s.shared)
  .map((step) => ({ ...step, runDir: run.runDir, recordKey: run.runKey ?? run.runDir, stage: stageOf ? stageOf(run.skill, step.name) : null })))

const TRAILING = Object.freeze([BETWEEN_STEPS, NOT_RECORDED])

const stepRows = (entries) => {
  const names = [...new Set(entries.map((e) => e.name))]
  const inOrder = [...names.filter((n) => !TRAILING.includes(n)), ...TRAILING.filter((n) => names.includes(n))]
  return inOrder.map((name) => {
    const own = entries.filter((e) => e.name === name)
    return { name, kind: name === BETWEEN_STEPS ? 'between' : 'step', runs: runCount(own), ...aggregate(own) }
  })
}

// runs: costSteps run views ({ skill, runDir, startedAt, steps }).
export const traceStepRows = (runs) => stepRows(entriesOf(runs, null))

// stageOf(skill, step) → the stage name; stages: the stage order (any other stage follows, first seen).
export const stagedStepRows = (runs, { stageOf, stages = [] }) => {
  const byStage = Map.groupBy(entriesOf(runs, stageOf), (e) => e.stage)
  const order = [...stages.filter((s) => byStage.has(s)), ...[...byStage.keys()].filter((s) => !stages.includes(s))]
  return order.flatMap((stage) => {
    const own = byStage.get(stage)
    const header = { name: stage, kind: 'stage', stage, runs: runCount(own), ...aggregate(own) }
    return [header, ...stepRows(own).map((row) => ({ ...row, stage }))]
  })
}
