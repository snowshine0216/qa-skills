// One qa-task-metrics/v1 `test_run` record per RUN_ID (SPEC-plan-run-metrics M3). PURE, no I/O.
// sessions: [{ sessionId, runtime, startedAt, endedAt, usage }] in time order; usage is null (no transcript)
// or { main: entries, active: intervals | null, subagents: [{ task, usage, active }], thinkingEffort? }, already clipped to
// this run's stamp window by the caller. Each session is one attempt; the steps are `coordinator` (every
// main thread) plus laneStepsOf (every subagent). Attempts and steps price the same entries with costRow,
// so both sum to the record cost. One unmeasured or unpriced session makes the record unavailable.
// activity: ISO timestamps of agent work; one outside every session window makes the record unavailable
// (lib/task-metrics unstamped.mjs, context.unstamped_activity counts them). With no session at all, that
// activity becomes one `unstamped` attempt, and the steps' tokens and AI time are unknown.
import { costRow } from '../../../../../lib/run-trace/usage/usageCost.mjs'
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { costSourceOf } from '../../../../../lib/task-metrics/costSource.mjs'
import { effortContext } from '../../../../../lib/task-metrics/effort.mjs'
import { joinEfforts, withThinkingEffort } from '../../../../../lib/task-metrics/thinkingEffort.mjs'
import { withStepIdentity } from '../../../../../lib/task-metrics/stepIdentity.mjs'
import { unstampedAttempt, unstampedCount } from '../../../../../lib/task-metrics/unstamped.mjs'
import { usageStepOf } from '../../../../../lib/task-metrics/usageStep.mjs'
import { laneStepsOf } from './lanes.mjs'

export const COORDINATOR_STEP = 'coordinator'
const VERDICTS = Object.freeze(['finished', 'paused'])
const STOPPED = 'stopped'
const NO_EFFORT = Object.freeze({ minutes: 0, byActivity: {} })

const windowSeconds = (s) => Math.max(0, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 1000))
const tokenTotal = (t) => t.input + t.output + t.cacheRead + t.cacheCreation
const sum = (values) => values.reduce((a, b) => a + b, 0)
const nullish = (v) => v ?? null

const allEntries = (usage) => [...usage.main, ...usage.subagents.flatMap((s) => s.usage ?? [])]

// The model with the most tokens, or null.
const topModelOf = (entries) => Object.entries(costRow(entries, LLM_RATE_AUTHORITY).byModel)
  .sort((a, b) => tokenTotal(b[1].tokens) - tokenTotal(a[1].tokens))[0]?.[0] ?? null

// The coordinator's model, else the busiest subagent model.
// The model that used the most tokens in the window, else the session's own model (a window with no usage).
const sessionModelOf = (usage) => topModelOf(usage.main) ?? topModelOf(allEntries(usage)) ?? usage.sessionModel ?? null

const attemptOf = ({ session, n, outcome, rates }) => {
  const usd = session.usage ? costRow(allEntries(session.usage), rates).usd : null
  return withThinkingEffort({
    n, kind: 'session', started_at: session.startedAt, ended_at: session.endedAt, outcome,
    model: (session.usage && sessionModelOf(session.usage)) ?? 'unknown', elapsed_seconds: windowSeconds(session),
    llm_cost_usd: usd, cost_source: usd === null ? 'unavailable' : 'transcript',
  }, session.usage?.thinkingEffort)
}

const outcomeOf = (last, state) => (last && VERDICTS.includes(state) ? state : STOPPED)

const sessionAttemptsOf = (sessions, state, rates) => sessions.map((session, i) => attemptOf({
  session, n: i + 1, rates, outcome: outcomeOf(i === sessions.length - 1, state),
}))

// No stamped session: the activity, if any, is one unavailable `unstamped` attempt.
const attemptsOf = ({ sessions, state, rates, activity }) => {
  if (sessions.length > 0) return sessionAttemptsOf(sessions, state, rates)
  const unstamped = unstampedAttempt(activity, outcomeOf(true, state))
  return unstamped ? [unstamped] : []
}

// On an unavailable record every attempt cost is null (attemptRules); each attempt keeps its own cost_source.
const maskAttempts = (attempts, unavailable) => (unavailable ? attempts.map((a) => ({ ...a, llm_cost_usd: null })) : attempts)

// A cost is null on an unavailable record; tokens and AI time are null when a session went unmeasured.
const masked = ({ unavailable, partial }) => (step) => ({
  ...step, llm_cost_usd: unavailable ? null : step.llm_cost_usd,
  ...(partial ? { tokens: null, ai_seconds: null } : {}),
})

const stepsOf = ({ sessions, elapsed, unavailable, rates }) => {
  const usages = sessions.map((s) => s.usage).filter(Boolean)
  const coordinator = usageStepOf({
    name: COORDINATOR_STEP, group: 'agent', rates, wallSeconds: elapsed,
    entries: usages.flatMap((u) => u.main), activeLists: usages.map((u) => u.active ?? null),
  })
  const lanes = laneStepsOf({ subagents: usages.flatMap((u) => u.subagents), rates })
  const partial = usages.length < sessions.length || sessions.length === 0
  return [coordinator, ...lanes].map(masked({ unavailable, partial }))
}

// Count keys carry a cases_ prefix: a bare `pass` key is refused as a credential key name (lib/credentialExposure.mjs).
const COUNT_KEYS = Object.freeze(['pass', 'fail', 'blocked', 'not_run', 'total'])
const countsContext = (counts) => Object.fromEntries(COUNT_KEYS.map((k) => [`cases_${k}`, nullish(counts?.[k])]))

const contextOf = ({ jiraKey, facts, steps, laneCount, sessions, gateWallSeconds, effort, unstamped }) => ({
  jira_key: jiraKey, ...countsContext(facts?.counts),
  defect_candidates: nullish(facts?.defect_candidates), automation_candidates: nullish(facts?.automation_candidates),
  lane_count: laneCount ?? steps.filter((s) => s.group === 'lane').length,
  session_count: sessions.length, gate_wall_seconds: nullish(gateWallSeconds), unstamped_activity: unstamped,
  ...effortContext(effort.byActivity),
})

const recordModelOf = (sessions) => {
  const usages = sessions.map((s) => s.usage).filter(Boolean)
  return topModelOf(usages.flatMap((u) => u.main)) ?? topModelOf(usages.flatMap(allEntries)) ?? usages.map((u) => u.sessionModel).find(Boolean) ?? 'unknown'
}

/** → one qa-task-metrics/v1 test_run record (see the header for the session shape). */
export const buildTestRunRecord = ({
  runId, jiraKey, harnessVersion, recordedAt, sessions, facts, effort, gateWallSeconds = null,
  laneCount = null, evidence, rates = LLM_RATE_AUTHORITY, activity = [],
}) => {
  const human = effort ?? NO_EFFORT
  const state = nullish(facts?.state)
  const unstamped = unstampedCount(sessions, activity)
  const measured = attemptsOf({ sessions, state, rates, activity })
  const source = unstamped > 0 ? 'unavailable' : costSourceOf(measured)
  const unavailable = source === 'unavailable'
  const attempts = maskAttempts(measured, unavailable)
  const elapsed = sum(attempts.map((a) => a.elapsed_seconds))
  const model = recordModelOf(sessions)
  const steps = withStepIdentity(stepsOf({ sessions, elapsed, unavailable, rates }), { model, effort: joinEfforts(attempts.map((a) => a.thinking_effort)) })
  return {
    schema: 'qa-task-metrics/v1', skill: 'qa-test-run', task_id: `test_run:${runId}`, run_id: runId, task_type: 'test_run',
    model, harness_version: harnessVersion, product_area: 'unknown',
    build_id: nullish(facts?.build), platform_version: null, agent_verdict: VERDICTS.includes(state) ? state : null,
    reference_verdict: null, evidence, round_id: `${jiraKey}@run-${runId}`, attempt: attempts.length, attempts,
    human_intervention_minutes: human.minutes, elapsed_seconds: elapsed,
    llm_cost_usd: unavailable ? null : sum(attempts.map((a) => a.llm_cost_usd)), llm_cost_source: source,
    evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    steps, context: contextOf({ jiraKey, facts, steps, laneCount, sessions, gateWallSeconds, effort: human, unstamped }),
    recorded_at: recordedAt,
  }
}
