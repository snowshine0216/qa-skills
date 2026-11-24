// Formal verification metrics (SPEC-scorecard-formal-tab §2; METRICS-CATALOG §3 "Formal verification").
// Pure. No targets (ADR 0041). Unknown is pending or left out, never 0.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { byLane, unit } from './joins.mjs'
import { reasonFrom } from './unitReasons.mjs'
import { modelShareMetric } from './formalShare.mjs'

const formalOf = (rows, kind) => byLane(rows, 'formal').filter((r) => r.facts?.kind === kind)
const metric = (id, toUnits) => (rows, ctx) => buildResult(catalogEntry(id), toUnits(rows, ctx), ctx)
const each = (kind, keep = () => true) => (rows) => formalOf(rows, kind).filter(keep).map((r) => unit(r, true))

// One unit per arrow: covered arrows hit, the rest (not tested, unmapped) miss.
const ARROW_REASONS = Object.freeze({
  covered: (f) => `arrow covered by a case in ${f.folder}`,
  uncovered: (f) => `arrow not covered by a case in ${f.folder} (not tested or unmapped)`,
})
const arrowUnits = (rows) => formalOf(rows, 'coverage')
  .filter((r) => Number.isSafeInteger(r.facts.arrows) && Number.isSafeInteger(r.facts.covered))
  .flatMap((r) => [
    ...Array.from({ length: r.facts.covered }, () => unit(r, true, undefined, reasonFrom(ARROW_REASONS, 'covered', r.facts))),
    ...Array.from({ length: r.facts.arrows - r.facts.covered }, () => unit(r, false, undefined, reasonFrom(ARROW_REASONS, 'uncovered', r.facts))),
  ])

const PLACED_REASONS = Object.freeze({
  placed: (f) => `went to ${f.wentTo}`,
  none: (f) => `went nowhere (${f.wentTo})`,
})
const resultUnits = (rows) => formalOf(rows, 'result').map((r) => unit(r, r.facts.placed === true, undefined, reasonFrom(PLACED_REASONS, r.facts.placed ? 'placed' : 'none', r.facts)))

// Able to fail: the able-to-fail copy broke a rule the plan's latest check run does not break.
const ABLE_REASONS = Object.freeze({
  'broke-feature-rule': (names) => `the able-to-fail run broke ${names.join(', ')}`,
  'broke-only-check-rules': () => 'the able-to-fail run broke only rules the check run also breaks',
  'broke-nothing': () => 'the able-to-fail run broke no rule',
  'no-able-to-fail-run': () => 'no able-to-fail run recorded for this plan',
})
const brokenNames = (run) => (run?.facts.rulesBroken ?? []).map((b) => b.name)
const latest = (runs) => [...runs].sort((a, b) => String(b.facts.startedAt ?? '').localeCompare(String(a.facts.startedAt ?? '')))[0] ?? null

// A runs.jsonl pointer read as a run: the plan's own index stands in when no run.json of it was read.
const pointerRun = (p) => ({ facts: { purpose: p.purpose, startedAt: p.endedAt, rulesBroken: (p.rulesBroken ?? []).map((name) => ({ name })) } })

// folder: a plan folder; tlcRows: formal tlc-run rows; indexedRuns: the plan's runs.jsonl pointers →
// { hit, code, rules } (the feature rules it broke).
export const ableToFailOf = (folder, tlcRows, indexedRuns = []) => {
  const read = tlcRows.filter((r) => r.facts.folder === folder)
  const mine = read.length ? read : indexedRuns.map(pointerRun)
  const atf = mine.filter((r) => r.facts.purpose === 'able-to-fail')
  const held = new Set(brokenNames(latest(mine.filter((r) => r.facts.purpose === 'check'))))
  const rules = [...new Set(atf.flatMap(brokenNames))].filter((name) => !held.has(name))
  const code = !atf.length ? 'no-able-to-fail-run' : rules.length ? 'broke-feature-rule' : atf.some((r) => brokenNames(r).length) ? 'broke-only-check-rules' : 'broke-nothing'
  return { hit: code === 'broke-feature-rule', code, rules }
}

const ableUnit = (runs) => (planRow) => {
  const { hit, code, rules } = ableToFailOf(planRow.facts.folder, runs, planRow.facts.indexedRuns ?? [])
  return unit(planRow, hit, undefined, reasonFrom(ABLE_REASONS, code, rules))
}
const ableUnits = (rows) => formalOf(rows, 'plan').filter((r) => r.facts.hasModel).map(ableUnit(formalOf(rows, 'tlc-run')))

// Replay gate (D6): a user-visible lead passes when at least 2 of 3 replays reproduce it.
const REPLAY_REASONS = Object.freeze({
  passed: (r) => `replay ${r.reproduced}/${r.attempts}: passed the gate`,
  failed: (r) => `replay ${r.reproduced}/${r.attempts}: did not pass the gate`,
  'not-replayed': () => 'user-visible lead not replayed yet',
})
const hasLead = (r) => (r.facts.violations ?? []).some((v) => v.userVisible && v.triage === 'lead')
export const passesReplayGate = (replay) => replay.reproduced * 3 >= replay.attempts * 2 && replay.attempts > 0
const passes = passesReplayGate
const replayUnit = (r) => {
  const replay = r.facts.replay
  if (!replay) return unit(r, null, undefined, reasonFrom(REPLAY_REASONS, 'not-replayed'))
  return unit(r, passes(replay), undefined, reasonFrom(REPLAY_REASONS, passes(replay) ? 'passed' : 'failed', replay))
}
const replayUnits = (rows) => formalOf(rows, 'pbt-run').filter(hasLead).map(replayUnit)

// Open backlog rows, with the count per surface.
const backlogOpen = (rows, ctx) => {
  const units = formalOf(rows, 'backlog-item').filter((r) => r.facts.status === 'open').map((r) => unit(r, true))
  const result = buildResult(catalogEntry('formal.base.backlog-open'), units, ctx)
  const shown = units.filter((u) => !ctx.unitFilter || ctx.unitFilter(u.row))
  const bySurface = shown.reduce((acc, u) => ({ ...acc, [u.row.facts.surface]: (acc[u.row.facts.surface] ?? 0) + 1 }), {})
  return { ...result, bySurface }
}

export const FORMAL_METRICS = Object.freeze({
  'formal.tla.plans': metric('formal.tla.plans', each('plan', (r) => r.facts.hasModel === true)),
  'formal.tla.arrow-coverage': metric('formal.tla.arrow-coverage', arrowUnits),
  'formal.tla.results-placed': metric('formal.tla.results-placed', resultUnits),
  'formal.tla.able-to-fail': metric('formal.tla.able-to-fail', ableUnits),
  'formal.pbt.runs': metric('formal.pbt.runs', each('pbt-run')),
  'formal.pbt.replayed': metric('formal.pbt.replayed', replayUnits),
  'formal.cost.model-share': modelShareMetric,
  'formal.base.backlog-open': backlogOpen,
})
