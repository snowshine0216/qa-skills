// One shared_session record per backfill unit (design-backfill.md T35, decisions 5 and 8). Pure, modelled on
// defect-verify's buildBatchRecord: a session part that paid several runs of one skill with no split between
// them, counted once, written in its host (first run folder by path). elapsed_seconds is 0: the wall time is in
// the run records. A unit with no usd (Codex tokens-only) is unavailable and keeps its tokens in the step.
import { basename } from 'node:path'
import { SCHEMA, SHARED_SESSION } from '../../../../../lib/task-metrics/schema.mjs'
import { HARNESS_UNKNOWN } from './overlay.mjs'
import { notRecordedStep } from './steps.mjs'

const EVALUATION = Object.freeze({ outcome_correct: null, evidence_sufficient: null, failure_category: null })

/** unit (chooseCosts shared[]), { evidence } (paths in the host folder) → a qa-task-metrics/v1 shared_session record. */
export const buildSharedRecord = (unit, { evidence = [] } = {}) => {
  const priced = Number.isFinite(unit.usd)
  const usd = priced ? unit.usd : null
  const model = unit.model ?? 'unknown'
  const endedAt = unit.endedAt ?? unit.startedAt
  const startedAt = unit.startedAt ?? endedAt
  const source = priced ? 'backfill' : 'unavailable'
  const runName = basename(unit.hostRunDir)
  return {
    schema: SCHEMA, skill: unit.skill, task_id: unit.taskId, run_id: runName, task_type: SHARED_SESSION, model,
    harness_version: HARNESS_UNKNOWN, product_area: 'shared', build_id: null, platform_version: null,
    agent_verdict: null, reference_verdict: null, evidence, round_id: runName, attempt: 1,
    attempts: [{ n: 1, kind: 'shared', started_at: startedAt, ended_at: endedAt, outcome: 'overhead', model, elapsed_seconds: 0, llm_cost_usd: usd, cost_source: source }],
    human_intervention_minutes: 0, elapsed_seconds: 0, llm_cost_usd: usd, llm_cost_source: source,
    evaluation: { ...EVALUATION }, steps: [notRecordedStep({ usd, tokens: unit.tokens })],
    context: {
      shared_runs: unit.runDirs.join(';'), shared_run_count: unit.runDirs.length, session_id: unit.sessionId, runtime: unit.runtime,
      part: unit.part, backfill_from: unit.from ?? 'none', backfill_source: 'shared',
    },
    recorded_at: endedAt,
  }
}
