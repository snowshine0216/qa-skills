// A valid qa-task-metrics/v1 record → one `task-metric` ledger row (SPEC D6). Pure.
// facts.pipeline = context.pipeline, else product_area. Only plain values leave: attempts keep
// their numbers and names, never their timestamps.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { shanghaiDay } from '../usage/sessionRows.mjs'

const attemptOf = (a) => ({ n: a.n, kind: a.kind, outcome: a.outcome, model: a.model, elapsed_seconds: a.elapsed_seconds, llm_cost_usd: a.llm_cost_usd })

const factsOf = (r) => {
  const c = r.context ?? {}
  return {
    skill: r.skill, taskType: r.task_type, pipeline: c.pipeline ?? r.product_area, platformVersion: r.platform_version ?? null,
    roundId: r.round_id, runId: r.run_id, attempt: r.attempt, attempts: r.attempts.map(attemptOf),
    costUsd: r.llm_cost_usd, costSource: r.llm_cost_source, elapsedSeconds: r.elapsed_seconds, humanMinutes: r.human_intervention_minutes,
    agentVerdict: r.agent_verdict, referenceVerdict: r.reference_verdict, evaluation: r.evaluation,
    tcId: c.tc_id ?? null, build: c.build ?? null, parentBuild: c.parent_build ?? null,
  }
}

/** record: a validated record; ref: its path under output/ (POSIX); hash: the file's sha256. */
export const taskMetricRow = ({ record, ref, hash, readAt }) => ({
  id: rowId('task-metric', record.skill, record.run_id, record.task_id), lane: 'task-metric',
  date: shanghaiDay(record.recorded_at), project: null, view: record.context?.view ?? null, job: record.context?.job ?? null, model: record.model,
  facts: factsOf(record), source: { kind: 'taskmetrics', ref, hash, readAt },
})
