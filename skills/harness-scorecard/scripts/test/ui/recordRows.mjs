// Test helper: qa-task-metrics/v1 records with steps, turned into `task-metric` ledger rows by the real reader
// row builder (readers/taskmetrics/rows.mjs), so a view test reads exactly the facts a collect writes. Pure data.
import { taskMetricRow } from '../../lib/readers/taskmetrics/rows.mjs'

const READ_AT = '2026-11-27T00:00:00Z'
const GROUPS = Object.freeze({ 'owner-review': 'gate', 'model-author': 'tla', 'model-run': 'tla', coverage: 'tla', '(between steps)': 'unrecorded', '(not recorded)': 'unrecorded' })
const UNRECORDED = new Set(['(between steps)', '(not recorded)'])

/** A record step: usd, tokens (default usd × 1000), AI and wall seconds; status 'ok' unless the step is unrecorded. */
export const recStep = (name, usd, { group = GROUPS[name] ?? 'agent', tokens = usd === null ? null : usd * 1000, ai = 60, wall = ai, ...rest } = {}) => ({
  name, group, llm_cost_usd: usd, tokens, ai_seconds: ai, wall_seconds: wall, machine_seconds: null,
  ...(UNRECORDED.has(name) ? {} : { status: 'ok' }), ...rest,
})

/** One attempt: kind, cost, elapsed seconds, started at. */
export const recAttempt = (n, kind, usd, { elapsed = 600, startedAt = '2026-11-24T02:00:00Z' } = {}) => ({
  n, kind, started_at: startedAt, ended_at: startedAt, outcome: 'ok', model: 'claude-opus-5-5', elapsed_seconds: elapsed, llm_cost_usd: usd,
})

const sumOrNull = (values) => (values.some((v) => v === null) ? null : values.reduce((a, b) => a + b, 0))

/**
 * A record of skill/type in run folder runDir (its metrics/ file is the ref). steps: record steps or null; the
 * record cost is the steps' sum unless costUsd or attempts say otherwise.
 */
export const recordRow = ({
  skill, taskType, runDir, runId = runDir.split('/').at(-1), taskId = `${taskType}:${runId}`, steps = null,
  costUsd, startedAt = '2026-11-24T02:00:00Z', attempts, context = {}, source = 'transcript', file = taskId.replace(/[^\w.-]+/g, '_'),
}) => {
  const usd = costUsd !== undefined ? costUsd : steps ? sumOrNull(steps.map((s) => s.llm_cost_usd)) : null
  const list = attempts ?? [recAttempt(1, 'session', usd, { startedAt })]
  const total = sumOrNull(list.map((a) => a.llm_cost_usd))
  const record = {
    schema: 'qa-task-metrics/v1', skill, task_id: taskId, run_id: runId, task_type: taskType, model: 'claude-opus-5-5', harness_version: 'h1',
    product_area: 'reports', build_id: null, platform_version: null, agent_verdict: null, reference_verdict: null, evidence: [], round_id: runId,
    attempt: list.length, attempts: list, human_intervention_minutes: 0, elapsed_seconds: list.reduce((a, x) => a + x.elapsed_seconds, 0),
    llm_cost_usd: total, llm_cost_source: total === null ? 'unavailable' : source,
    evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null }, recorded_at: startedAt, context,
    ...(steps ? { steps } : {}),
  }
  return { ...taskMetricRow({ record, ref: `${runDir}/metrics/${file}.json`, hash: null, readAt: READ_AT }), corrections: [], verdictOverride: null }
}

/** A backfilled shared_session record hosted in runDir: one '(not recorded)' step holding the shared cost. */
export const sharedRow = ({ skill, runDir, sessionId, usd, runs, startedAt }) => recordRow({
  skill, taskType: 'shared_session', runDir, taskId: `shared_session:claude:${sessionId}`, source: 'backfill', startedAt,
  steps: [recStep('(not recorded)', usd, { ai: null, wall: null })],
  attempts: [recAttempt(1, 'shared', usd, { elapsed: 0, startedAt })],
  context: { shared_runs: runs.join(';'), shared_run_count: runs.length, session_id: sessionId, runtime: 'claude', backfill_source: 'shared' },
})
