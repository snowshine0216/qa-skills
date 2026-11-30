// One qa-task-metrics/v1 `wdio_author_run` record per qa-wdio-author run (SPEC-author-metrics) — PURE, no I/O.
// Inputs are already read by the caller:
//   traceRecords: the run's trace.jsonl records (null when the file is missing);
//   facts: authorFactsOf({ task, run, ciTrigger }) (facts.mjs);
//   sessions: the run's own stamps in time order, [{ sessionId, runtime, startedAt, endedAt, usage }], usage
//     null (no transcript, another runtime) or { main, active, subagents: [{ task, usage, active, agentType? }] }
//     clipped to the stamp window (lib/task-metrics clipUsage.mjs);
//   effort: effortOf(<the run's qa-wdio-author effort entries>) — activity = the halt reason answered.
// One unmeasured or unpriced session, or trace activity outside every stamp window, makes the record
// unavailable: every attempt and step cost is null, never a guess. The verdict is finalized (run.json
// finalized_at), halted (the last stage event is a phase_halt), failed (the last is a stage fail) or
// in-progress. reference_verdict stays null: the scorecard settles the merge through GitHub.
import { joinEfforts } from '../../../../../lib/task-metrics/thinkingEffort.mjs'
import { withStepIdentity } from '../../../../../lib/task-metrics/stepIdentity.mjs'
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { costSourceOf } from '../../../../../lib/task-metrics/costSource.mjs'
import { effortContext } from '../../../../../lib/task-metrics/effort.mjs'
import { SCHEMA } from '../../../../../lib/task-metrics/schema.mjs'
import { allEntries, authorAttemptsOf, topModelOf, unstampedCount } from './attempts.mjs'
import { gapSecondsOf, haltGapsOf, isHaltRecord } from './halts.mjs'
import { authorStepsOf } from './steps.mjs'

const SKILL = 'qa-wdio-author'
const TASK_TYPE = 'wdio_author_run'
const NO_EFFORT = Object.freeze({ minutes: 0, byActivity: {} })

const sum = (values) => values.reduce((a, b) => a + b, 0)
const nullish = (v) => v ?? null
const lastStageEvent = (records) => records.filter((r) => r?.kind === 'stage' || isHaltRecord(r)).at(-1) ?? null

const verdictOf = (records, facts) => {
  if (facts?.finalizedAt) return 'finalized'
  const last = lastStageEvent(records)
  if (isHaltRecord(last)) return 'halted'
  return last?.lifecycle === 'fail' ? 'failed' : 'in-progress'
}

// A cost is null on an unavailable record; tokens and AI time are null when a session went unmeasured.
const masked = ({ unavailable, partial }) => (step) => ({
  ...step, llm_cost_usd: unavailable ? null : step.llm_cost_usd, ...(partial ? { tokens: null, ai_seconds: null } : {}),
})

const stepsFor = ({ records, gaps, sessions, unavailable, rates }) => {
  const usages = sessions.map((s) => s.usage).filter(Boolean)
  const partial = sessions.length === 0 || usages.length < sessions.length
  return authorStepsOf({ traceRecords: records, gaps, usages, rates }).map(masked({ unavailable, partial }))
}

const recordModelOf = (sessions, rates) => {
  const usages = sessions.map((s) => s.usage).filter(Boolean)
  return topModelOf(usages.flatMap((u) => u.main ?? []), rates) ?? topModelOf(usages.flatMap(allEntries), rates)
    ?? usages.map((u) => u.sessionModel).find(Boolean) ?? 'unknown'
}

const contextOf = ({ facts, verdict, records, traced, gaps, sessions, unstamped, effort }) => ({
  jira_key: nullish(facts?.jiraKey), halt_stage: verdict === 'halted' ? lastStageEvent(records).stage : null,
  pr_number: nullish(facts?.prNumber), ci_job: nullish(facts?.ciJob), plan_feedback_rounds: nullish(facts?.planFeedbackRounds),
  session_count: sessions.length, gate_wall_seconds: traced ? gapSecondsOf(gaps) : null, unstamped_activity: unstamped,
  ...effortContext(effort.byActivity),
})

const costOf = (attempts, records, sessions) => {
  const unstamped = unstampedCount(sessions, records)
  const source = unstamped > 0 ? 'unavailable' : costSourceOf(attempts)
  return { unstamped, source, unavailable: source === 'unavailable' }
}

/** → one qa-task-metrics/v1 wdio_author_run record (see the header for the input shapes). */
export const buildAuthorRunRecord = ({
  runId, harnessVersion, recordedAt, traceRecords = null, facts = null, sessions = [], effort = null,
  evidence = [], rates = LLM_RATE_AUTHORITY,
}) => {
  const records = Array.isArray(traceRecords) ? traceRecords : []
  const human = effort ?? NO_EFFORT
  const gaps = haltGapsOf(records, sessions)
  const measured = authorAttemptsOf({ sessions, traceRecords: records, rates })
  const { unstamped, source, unavailable } = costOf(measured, records, sessions)
  const attempts = unavailable ? measured.map((a) => ({ ...a, llm_cost_usd: null })) : measured
  const model = recordModelOf(sessions, rates)
  const steps = withStepIdentity(stepsFor({ records, gaps, sessions, unavailable, rates }), { model, effort: joinEfforts(attempts.map((a) => a.thinking_effort)) })
  const verdict = verdictOf(records, facts)
  return {
    schema: SCHEMA, skill: SKILL, task_id: `wdio_author:${runId}`, run_id: runId, task_type: TASK_TYPE,
    model, harness_version: harnessVersion, product_area: 'unknown',
    build_id: nullish(facts?.buildId), platform_version: null, agent_verdict: verdict, reference_verdict: null, evidence,
    round_id: `${facts?.feature ?? 'unknown'}@author-${runId}`, attempt: attempts.length, attempts,
    human_intervention_minutes: human.minutes, elapsed_seconds: sum(attempts.map((a) => a.elapsed_seconds)),
    llm_cost_usd: unavailable ? null : sum(attempts.map((a) => a.llm_cost_usd)), llm_cost_source: source,
    evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    ...(steps.length > 0 ? { steps } : {}),
    context: contextOf({ facts, verdict, records, traced: Array.isArray(traceRecords), gaps, sessions, unstamped, effort: human }),
    recorded_at: recordedAt,
  }
}
