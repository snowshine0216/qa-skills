// A valid qa-task-metrics/v1 record → one `task-metric` ledger row (SPEC D6). Pure.
// date is the Asia/Shanghai day the run started (earliest parsable attempts[].started_at), else recorded_at's day,
// so a record rewritten later stays on its run day.
// facts.pipeline = context.pipeline, else product_area. Only plain values leave: attempts keep
// their numbers and names (and thinking_effort when the record has it), never their timestamps. Steps keep their plain numbers (null stays null); context is a
// shallow copy of the validator-checked flat scalars, so a view reads cases_*, *_machine_seconds etc. directly.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'

const shanghaiDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(iso))
const startedMs = (a) => Date.parse(a?.started_at)
const runDayOf = (r) => {
  const starts = (r.attempts ?? []).map(startedMs).filter(Number.isFinite)
  return shanghaiDay(starts.length > 0 ? Math.min(...starts) : r.recorded_at)
}

const attemptOf = (a) => ({
  n: a.n, kind: a.kind, outcome: a.outcome, model: a.model, elapsed_seconds: a.elapsed_seconds, llm_cost_usd: a.llm_cost_usd,
  ...(typeof a.thinking_effort === 'string' ? { thinking_effort: a.thinking_effort } : {}),
})

// model / effort: optional step keys (SPEC defect-verify-auto-mode A6), kept only when the record has them.
const optional = (s, key) => (s[key] === undefined ? {} : { [key]: s[key] })
const stepOf = (s) => ({
  name: s.name, group: s.group, phase: s.phase ?? null, status: s.status ?? null, llm_cost_usd: s.llm_cost_usd,
  tokens: s.tokens, ai_seconds: s.ai_seconds, wall_seconds: s.wall_seconds, machine_seconds: s.machine_seconds,
  ...optional(s, 'model'), ...optional(s, 'effort'),
})

// failed / skipped: an owner-review gate closed with --fail / --skip (qa-test-plan rounds.mjs, T27c).
const DECISIONS = Object.freeze(['approved', 'changes-requested', 'rejected', 'failed', 'skipped'])
const decisionOf = (r) => (r.task_type === 'plan_round' && DECISIONS.includes(r.reference_verdict) ? r.reference_verdict : null)

const factsOf = (r) => {
  const c = r.context ?? {}
  return {
    skill: r.skill, taskType: r.task_type, pipeline: c.pipeline ?? r.product_area, platformVersion: r.platform_version ?? null,
    roundId: r.round_id, runId: r.run_id, attempt: r.attempt, attempts: r.attempts.map(attemptOf),
    costUsd: r.llm_cost_usd, costSource: r.llm_cost_source, elapsedSeconds: r.elapsed_seconds, humanMinutes: r.human_intervention_minutes,
    agentVerdict: r.agent_verdict, referenceVerdict: r.reference_verdict, evaluation: r.evaluation,
    tcId: c.tc_id ?? null, tcName: c.tc_name ?? null, build: c.build ?? null, parentBuild: c.parent_build ?? null,
    harnessVersion: r.harness_version, jiraKey: c.jira_key ?? null, gateWallSeconds: c.gate_wall_seconds ?? null, decision: decisionOf(r),
    steps: Array.isArray(r.steps) ? r.steps.map(stepOf) : null, context: r.context ? { ...r.context } : null,
  }
}

/** record: a validated record; ref: its path under output/ (POSIX); hash: the file's sha256. */
export const taskMetricRow = ({ record, ref, hash, readAt }) => ({
  id: rowId('task-metric', record.skill, record.run_id, record.task_id), lane: 'task-metric',
  date: runDayOf(record), project: null, view: record.context?.view ?? null, job: record.context?.job ?? null, model: record.model,
  facts: factsOf(record), source: { kind: 'taskmetrics', ref, hash, readAt },
})
