// One qa-task-metrics/v1 `plan_round` record per closed plan round (SPEC-plan-run-metrics M2) — PURE.
//
// sessions are the folder's stamped sessions, their usage already clipped to the stamp windows by the
// caller: [{ sessionId, runtime, startedAt, endedAt, usage: null | { main, subagents: [{ usage, active, task }], active, thinkingEffort? } }].
// A session attempt carries the session's thinking_effort when known (SPEC-nft-tab-layout L5).
// Only what falls inside the round's (start, end] window counts (roundIndexAt, the same rule machine
// time uses), so one entry lands in exactly one round. Each overlapping session is one attempt; a
// session whose usage could not be read, an unpriced model, or a round with no stamped session makes
// the record unavailable (cost null, never a guess). Steps come from lib/task-metrics stepsOf over the
// round's stage windows, priced by the same costRow as the attempts, plus the round's TLA+ and PBT
// machine seconds (formalTime.mjs). activity lists ISO timestamps of agent work (stage opens, TLC/coverage/PBT
// starts); one inside the round but outside every stamped session window [startedAt, endedAt ?? round.end] means
// the round's work ran in unstamped sessions, so its LLM cost is unavailable (context.unstamped_activity counts them).
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'
import { costSourceOf } from '../../../../../lib/task-metrics/costSource.mjs'
import { partitionByWindows, stepsOf } from '../../../../../lib/task-metrics/ownCost.mjs'
import { secretErrors } from '../../../../../lib/task-metrics/safety.mjs'
import { SCHEMA } from '../../../../../lib/task-metrics/schema.mjs'
import { joinEfforts, withThinkingEffort } from '../../../../../lib/task-metrics/thinkingEffort.mjs'
import { withStepIdentity } from '../../../../../lib/task-metrics/stepIdentity.mjs'
import { featureKeyOf } from './formalTime.mjs'
import { roundIndexAt } from './rounds.mjs'

const GROUPS = Object.freeze({ 'owner-review': 'gate', 'model-author': 'tla', 'model-run': 'tla', coverage: 'tla', pbt: 'pbt' })
const MACHINE = Object.freeze([['model-run', 'model_run_seconds'], ['coverage', 'coverage_seconds'], ['pbt', 'pbt_seconds']])
const ZERO_MACHINE = Object.freeze({ model_run_seconds: 0, coverage_seconds: 0, pbt_seconds: 0, pbt_runs: 0 })

const ms = (iso) => Date.parse(iso)
const sum = (list) => list.reduce((a, b) => a + b, 0)
const seconds = (from, to) => Math.max(0, Math.round((ms(to) - ms(from)) / 1000))
const tokenTotal = (t) => t.input + t.output + t.cacheRead + t.cacheCreation
const earliest = (list) => list.filter(Boolean).reduce((a, b) => (ms(b) < ms(a) ? b : a), list.find(Boolean) ?? null)

// Round 1 has no lower bound; its slices fall back to the earliest traced moment of the round.
const floorOf = (round) => round.start ?? earliest([...round.stageWindows.map((w) => w.openedAt), round.gate.openedAt])

const overlaps = (round) => (s) => (s.startedAt == null || ms(s.startedAt) <= ms(round.end))
  && (s.endedAt == null || round.start === null || ms(s.endedAt) > ms(round.start))

const windowOf = (round, s) => {
  const lower = round.start ?? s.startedAt ?? floorOf(round)
  const startedAt = s.startedAt != null && ms(s.startedAt) > ms(lower) ? s.startedAt : lower
  const endedAt = s.endedAt != null && ms(s.endedAt) < ms(round.end) ? s.endedAt : round.end
  return { startedAt, endedAt }
}

const keepIn = (round) => (item) => roundIndexAt([round], item.ts) === round.n
const listIn = (list, keep) => (Array.isArray(list) ? list.filter(keep) : null)

const usageIn = (round, usage) => {
  const keep = keepIn(round)
  return {
    main: (usage.main ?? []).filter(keep), active: listIn(usage.active, keep),
    subagents: (usage.subagents ?? []).map((s) => ({ usage: (s.usage ?? []).filter(keep), active: listIn(s.active, keep) ?? [] })),
  }
}

const priceOf = (usage, rates) => costSessionUsage(
  { main: usage.main, subagents: usage.subagents.map((s, i) => ({ id: `subagent-${i + 1}`, usage: s.usage })) },
  rates ? { rates } : {},
)

const sliceOf = (round, rates) => (session) => {
  const usage = session.usage ? usageIn(round, session.usage) : null
  return {
    window: windowOf(round, session), usage, cost: usage ? priceOf(usage, rates) : null,
    effort: session.usage?.thinkingEffort ?? null, sessionModel: session.usage?.sessionModel ?? null,
  }
}

// The model with the most tokens across models maps ({ [model]: { tokens } }), or null.
const topModel = (modelMaps) => {
  const totals = modelMaps.flatMap((m) => Object.entries(m)).reduce((acc, [model, v]) => ({ ...acc, [model]: (acc[model] ?? 0) + tokenTotal(v.tokens) }), {})
  return Object.entries(totals).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

const attemptOf = (available) => (slice, i) => withThinkingEffort({
  n: i + 1, kind: 'session', started_at: slice.window.startedAt, ended_at: slice.window.endedAt, outcome: 'stopped',
  model: (slice.cost ? topModel([slice.cost.main.models]) : null) ?? slice.sessionModel ?? 'unknown',
  elapsed_seconds: seconds(slice.window.startedAt, slice.window.endedAt),
  llm_cost_usd: available ? slice.cost.usd : null, cost_source: available ? 'transcript' : 'unavailable',
}, slice.effort)

// No stamped session overlaps the round: one honest unknown attempt over the round window.
const unstampedAttempt = (round) => {
  const startedAt = floorOf(round) ?? round.end
  return { n: 1, kind: 'unstamped', started_at: startedAt, ended_at: round.end, outcome: 'stopped', model: 'unknown', elapsed_seconds: seconds(startedAt, round.end), llm_cost_usd: null, cost_source: 'unavailable' }
}

const stageWindowsOf = (round) => {
  const lastStatus = Object.fromEntries(round.stageWindows.map((w) => [w.name, w.status]))
  return round.stageWindows.map((w) => ({ name: w.name, start: ms(w.openedAt), end: ms(w.closedAt), group: GROUPS[w.name] ?? 'agent', status: lastStatus[w.name] }))
}

const firstOf = (items) => items.reduce((a, b) => (ms(b.ts) < ms(a.ts) ? b : a))

// The stage whose window holds the subagent's first entry in the round, or null.
const stageOfSubagent = (items, stageWindows) => {
  if (items.length === 0) return null
  const owners = stageWindows.map((w) => ({ id: w.name, windows: [w] }))
  const { byOwner } = partitionByWindows([firstOf(items)], owners)
  return Object.keys(byOwner).find((id) => byOwner[id].length > 0) ?? null
}

const mergedUsage = (usages, stageWindows) => {
  const subagents = usages.flatMap((u) => u.subagents)
  const usage = { main: usages.flatMap((u) => u.main), subagents: subagents.map((s) => ({ stage: stageOfSubagent(s.usage, stageWindows), usage: s.usage })) }
  const timed = usages.every((u) => u.active !== null)
  return { usage, active: timed ? { main: usages.flatMap((u) => u.active), subagents: subagents.map((s) => s.active) } : undefined }
}

const machineStep = (name, group, n) => ({ name, group, llm_cost_usd: 0, tokens: 0, ai_seconds: 0, wall_seconds: null, machine_seconds: n, status: 'ok' })

const withMachine = (steps, machine) => MACHINE.reduce((acc, [name, field]) => {
  if (acc.some((s) => s.name === name)) return acc.map((s) => (s.name === name ? { ...s, machine_seconds: (s.machine_seconds ?? 0) + machine[field] } : s))
  return machine[field] > 0 ? [...acc, machineStep(name, GROUPS[name], machine[field])] : acc
}, steps)

const stepsFor = ({ round, slices, machine, available, rates }) => {
  const stageWindows = stageWindowsOf(round)
  const usages = slices.map((s) => s.usage).filter(Boolean)
  const { usage, active } = mergedUsage(usages, stageWindows)
  const traced = stepsOf({ usage, stageWindows, active, ...(rates ? { rates } : {}) })
  const steps = withMachine(traced, machine)
  return available ? steps : steps.map((s) => ({ ...s, llm_cost_usd: null }))
}

const safeReason = (reason) => (typeof reason === 'string' && reason !== '' && secretErrors({ reason }).length === 0 ? reason : null)
const numberOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const flag = (v) => (typeof v === 'boolean' ? Number(v) : null)

const contextOf = ({ folder, round, facts, machine, sessionCount, minutesReported, unstamped }) => ({
  jira_key: featureKeyOf(folder), folder, stage: round.stage,
  gate_wall_seconds: seconds(round.gate.openedAt, round.gate.closedAt), decision_reason: safeReason(round.reason),
  cases: numberOrNull(facts?.cases), questions: numberOrNull(facts?.questions), has_model: flag(facts?.hasModel),
  tla_machine_seconds: machine.model_run_seconds + machine.coverage_seconds, pbt_machine_seconds: machine.pbt_seconds,
  pbt_runs: machine.pbt_runs, session_count: sessionCount, owner_minutes_reported: Number(minutesReported),
  unstamped_activity: unstamped,
})

const insideStamp = (round, ts) => (s) => (s.startedAt == null || ms(s.startedAt) <= ms(ts)) && ms(ts) <= ms(s.endedAt ?? round.end)

// Activity timestamps inside the round that no stamped session window holds.
const unstampedCount = (round, sessions, activity) => (Array.isArray(activity) ? activity : [])
  .filter((ts) => typeof ts === 'string' && roundIndexAt([round], ts) === round.n)
  .filter((ts) => !sessions.some(insideStamp(round, ts))).length

const attemptsFor = (round, slices, available) => (slices.length === 0 ? [unstampedAttempt(round)] : slices.map(attemptOf(available)))

/** One plan round → a qa-task-metrics/v1 `plan_round` record. machine: machineByRound(...)[round.n]. */
export const buildPlanRoundRecord = ({ folder, round, sessions = [], machine, facts = {}, effortMinutes = null, harnessVersion, recordedAt, evidence = [], rates, activity = [] }) => {
  const slices = sessions.filter(overlaps(round)).map(sliceOf(round, rates))
  const unstamped = unstampedCount(round, sessions, activity)
  const available = unstamped === 0 && slices.length > 0 && slices.every((s) => typeof s.cost?.usd === 'number')
  const attempts = attemptsFor(round, slices, available)
  const model = topModel(slices.filter((s) => s.cost).map((s) => s.cost.main.models)) ?? slices.map((s) => s.sessionModel).find(Boolean) ?? 'unknown'
  const identity = { model, effort: joinEfforts(attempts.map((a) => a.thinking_effort)) }
  const steps = withStepIdentity(stepsFor({ round, slices, machine: machine ?? ZERO_MACHINE, available, rates }), identity)
  const minutes = round.minutes ?? effortMinutes
  return {
    schema: SCHEMA, skill: 'qa-test-plan', task_id: `plan_round:${folder}:r${round.n}`, run_id: folder, task_type: 'plan_round',
    model, harness_version: harnessVersion,
    product_area: facts?.productArea ?? 'unknown', build_id: null, platform_version: null,
    agent_verdict: round.stage, reference_verdict: round.decision || null, evidence,
    round_id: `${featureKeyOf(folder) ?? folder}@plan-r${round.n}`, attempt: attempts.length, attempts,
    human_intervention_minutes: minutes ?? 0, elapsed_seconds: sum(attempts.map((a) => a.elapsed_seconds)),
    llm_cost_usd: available ? sum(attempts.map((a) => a.llm_cost_usd)) : null, llm_cost_source: costSourceOf(attempts),
    evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    ...(steps.length > 0 ? { steps } : {}),
    context: contextOf({ folder, round, facts, machine: machine ?? ZERO_MACHINE, sessionCount: slices.length, minutesReported: minutes != null, unstamped }),
    recorded_at: recordedAt,
  }
}
