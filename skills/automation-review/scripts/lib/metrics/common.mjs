// What every record of a run shares (SPEC D3/D4): the pipeline, round and the record skeleton. Pure.
import { costSourceOf, totalsOf, withThinkingEffort } from '../../../../../lib/task-metrics/index.mjs'

export const SKILL_NAME = 'automation-review'
export const NO_MODEL = 'none'
// An attempt decided by a deterministic rule (or left un-judged) runs no model: it says so rather than 'none'.
export const NO_LLM = 'no-llm'
const VIEW_PIPELINE = Object.freeze({ Grid: 'grid', ReportEditor: 'reporteditor', LibraryHome: 'libraryhome', CustomAppWebTest: 'customapp', SubscriptionWebTest: 'subscription' })

export const valueOf = (field) => (field && Object.hasOwn(field, 'value') ? field.value : null)
export const isoOf = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z')
export const secondsBetween = (a, b) => {
  const s = (Date.parse(b) - Date.parse(a)) / 1000
  return Number.isFinite(s) && s > 0 ? Math.round(s) : 0
}
export const clip = (text, n = 120) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, n) || 'unknown'

/** Legacy `afternoon` cases carry no pipeline: the view says it (Grid → grid …), else the profile id. */
export const pipelineOf = (kase, run) => kase?.pipeline ?? VIEW_PIPELINE[kase?.view ?? kase?.source] ?? run.profile

/** { pipeline, version, roundId } of a run: the stored round, else (legacy) `<pipeline>@<libraryVersion>`, else the runId. */
export const roundOf = (run, cases) => {
  const pipeline = pipelineOf(cases[0], run)
  const version = run.round?.platformVersion ?? cases.map((c) => valueOf(c.server?.libraryVersion)).find((v) => typeof v === 'string') ?? null
  return { pipeline, version, roundId: run.round?.roundId ?? (version ? `${pipeline}@${version}` : run.runId) }
}

const flat = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null))

/** One attempt without its number; cost null is allowed here, normalizeCosts makes the record consistent. effort: thinking_effort when known. */
export const attemptOf = ({ kind, startedAt, endedAt, outcome, model, elapsed, cost, effort }) => withThinkingEffort({
  kind, started_at: startedAt, ended_at: endedAt, outcome: clip(outcome), model: model ?? NO_MODEL,
  elapsed_seconds: elapsed ?? 0, llm_cost_usd: cost === undefined ? null : cost,
}, effort)

export const numbered = (attempts) => attempts.map((a, i) => ({ ...a, n: i + 1 }))

/**
 * The cost source and costs of a list of attempts (SPEC D3): only rule attempts → known zero ('reported');
 * any unknown cost → the whole record is 'unavailable' with null costs (a total with an unknown part is unknown,
 * never 0); else costSourceOf(attempts): 'transcript' when every attempt is transcript-priced, 'reported' when one
 * names cost_source 'reported' (a scheduled session's attempt, sessionAttempt.mjs), so a later merge never relabels it.
 */
export const normalizeCosts = (attempts) => {
  if (attempts.every((a) => a.kind === 'rule')) return { source: 'reported', attempts: attempts.map((a) => ({ ...a, llm_cost_usd: 0 })) }
  if (attempts.some((a) => a.llm_cost_usd === null)) return { source: 'unavailable', attempts: attempts.map((a) => ({ ...a, llm_cost_usd: null })) }
  return { source: costSourceOf(attempts), attempts }
}

/** The qa-task-metrics/v1 record skeleton: totals from the attempts, evaluation unsettled. */
export const skeleton = ({ common, taskId, taskType, verdict, evidence, attempts: raw, minutes = 0, context, now }) => {
  // A run that never recorded a phase time (an old or partial run.json) gets the recording time, never an invalid record.
  const stamped = raw.map((a) => ({ ...a, started_at: a.started_at ?? isoOf(now), ended_at: a.ended_at ?? a.started_at ?? isoOf(now) }))
  const norm = normalizeCosts(stamped)
  const list = numbered(norm.attempts)
  return {
    schema: 'qa-task-metrics/v1', skill: SKILL_NAME, task_id: taskId, run_id: common.run.runId, task_type: taskType,
    model: list.at(-1)?.model ?? NO_MODEL, harness_version: common.harnessVersion, product_area: common.round.pipeline,
    build_id: common.round.version, platform_version: common.round.version, agent_verdict: verdict,
    reference_verdict: null, evidence, round_id: common.round.roundId, ...totalsOf(list), attempts: list,
    human_intervention_minutes: minutes, llm_cost_source: norm.source,
    evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    context: flat(context), recorded_at: isoOf(now),
  }
}
