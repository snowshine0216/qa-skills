// qa-task-metrics/v1 `wdio_fix_run` records for a direct qa-wdio-fix-jobs run, one per round
// (SPEC-fixjobs-metrics) — PURE, no I/O.
// Rounds (rounds.mjs): `draft` before the first approval, then one per approved authorization_digest; the
// approvals split every session, usage entry, stage and effort entry by time, so nothing counts in two rounds.
// The draft is left out when nothing was observed in it; an approved round always has its record.
// Each overlapping session is one attempt (sessionSlices.mjs); a round no stamped session overlaps gets one
// unavailable `unstamped` attempt. Steps: the trace stages, the plan-review gate and `(between steps)`.
// A --case folder (caseFolder.mjs) has no record: automation-review's script_fix records cover it.
//
// Input: folder (the run folder name), runDir (path text), plan (parsed work/fix_plan.json or null),
// priorApprovals ([{ digest, approvedAt }] of earlier digests), sessions (sessionSlices.mjs shape),
// traceRecords (trace.jsonl), prEvents (events/pr-link-*.json), effort (this skill's qa-human-effort/v1
// entries), harnessVersion, recordedAt, evidence, rates.
import { joinEfforts } from '../../../../../lib/task-metrics/thinkingEffort.mjs'
import { withStepIdentity } from '../../../../../lib/task-metrics/stepIdentity.mjs'
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { costSourceOf } from '../../../../../lib/task-metrics/costSource.mjs'
import { effortContext, effortOf } from '../../../../../lib/task-metrics/effort.mjs'
import { SCHEMA } from '../../../../../lib/task-metrics/schema.mjs'
import { isCaseFolder } from './caseFolder.mjs'
import { buildIdOf, prContext, prEventsIn, verdictOf } from './outcome.mjs'
import { DRAFT, approvalsOf, effortIn, fixRounds, roundIdOf, taskIdOf } from './rounds.mjs'
import { modelOf, sliceAttempt, slicesIn, stepsIn } from './sessionSlices.mjs'
import { gateSecondsIn, lastStageFailed, roundStageWindows } from './stageWindows.mjs'

export const SKILL = 'qa-wdio-fix-jobs'
export const TASK_TYPE = 'wdio_fix_run'

const ms = (iso) => Date.parse(iso)
const iso = (msValue) => new Date(msValue).toISOString()
const sum = (list) => list.reduce((a, b) => a + b, 0)

const factsOf = (input, rounds, ids) => (round, i) => {
  const id = ids[i]
  return {
    round, id, isLast: i === rounds.length - 1,
    slices: slicesIn({ round, sessions: input.sessions, recordedAt: input.recordedAt, rates: input.rates }),
    stageWindows: roundStageWindows({ traceRecords: input.traceRecords, round, approvals: input.approvals, recordedAt: input.recordedAt }),
    prs: prEventsIn(round, input.prEvents),
    effort: effortIn({ round, id, ids, entries: input.effort }),
  }
}

const observed = (f) => f.round.key !== DRAFT || [f.slices, f.stageWindows, f.prs, f.effort].some((l) => l.length > 0)

// The earliest moment observed in the round: its first stage, PR or effort entry.
const firstActivity = (f) => {
  const times = [...f.stageWindows.map((w) => w.start), ...f.prs.map((e) => ms(e.now)), ...f.effort.map((e) => ms(e.at))]
  return times.length ? iso(Math.min(...times)) : null
}

const unstampedAttempt = (f, recordedAt, outcome) => {
  const endedAt = f.round.end ?? recordedAt
  const startedAt = f.round.start ?? firstActivity(f) ?? endedAt
  return {
    n: 1, kind: 'unstamped', started_at: startedAt, ended_at: endedAt, outcome, model: 'unknown',
    elapsed_seconds: Math.max(0, Math.round((ms(endedAt) - ms(startedAt)) / 1000)), llm_cost_usd: null, cost_source: 'unavailable',
  }
}

const attemptsOf = (f, verdict, input) => {
  if (f.slices.length === 0) return [unstampedAttempt(f, input.recordedAt, verdict)]
  const last = f.slices.length - 1
  return f.slices.map((slice, i) => sliceAttempt({ slice, n: i + 1, outcome: i === last ? verdict : 'stopped', rates: input.rates }))
}

const contextOf = (f, folder, human) => ({
  folder, plan_digest: f.round.digest, approved_at: f.round.approvedAt, ...prContext(f.prs),
  session_count: f.slices.length, gate_wall_seconds: gateSecondsIn(f.stageWindows), ...effortContext(human.byActivity),
})

const recordOf = (input) => (f) => {
  const verdict = verdictOf({ prs: f.prs, isLast: f.isLast, lastFailed: lastStageFailed(f.stageWindows) })
  const measured = attemptsOf(f, verdict, input)
  const source = costSourceOf(measured)
  const available = source !== 'unavailable'
  const attempts = available ? measured : measured.map((a) => ({ ...a, llm_cost_usd: null }))
  const model = modelOf(f.slices, input.rates)
  const identity = { model, effort: joinEfforts(f.slices.map((slice) => slice.effort)) }
  const steps = withStepIdentity(stepsIn({ slices: f.slices, stageWindows: f.stageWindows, available, rates: input.rates }), identity)
  const human = effortOf(f.effort)
  return {
    schema: SCHEMA, skill: SKILL, task_id: taskIdOf(input.folder, f.round), run_id: input.folder, task_type: TASK_TYPE,
    model, harness_version: input.harnessVersion, product_area: 'unknown',
    build_id: buildIdOf(f.prs), platform_version: null, agent_verdict: verdict, reference_verdict: null,
    evidence: input.evidence, round_id: f.id, attempt: attempts.length, attempts,
    human_intervention_minutes: human.minutes, elapsed_seconds: sum(attempts.map((a) => a.elapsed_seconds)),
    llm_cost_usd: available ? sum(attempts.map((a) => a.llm_cost_usd)) : null, llm_cost_source: source,
    evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    ...(steps.length > 0 ? { steps } : {}), context: contextOf(f, input.folder, human), recorded_at: input.recordedAt,
  }
}

/** → the folder's wdio_fix_run records, one per round in time order; [] for a --case folder. */
export const buildWdioFixRecords = ({
  folder, runDir, plan = null, priorApprovals = [], sessions = [], traceRecords = [], prEvents = [], effort = [],
  harnessVersion, recordedAt, evidence = [], rates = LLM_RATE_AUTHORITY,
}) => {
  if (isCaseFolder({ runDir, plan })) return []
  const approvals = approvalsOf({ plan, prior: priorApprovals })
  const rounds = fixRounds(approvals)
  const ids = rounds.map((r) => roundIdOf(folder, r))
  const input = { folder, sessions, traceRecords, prEvents, effort, harnessVersion, recordedAt, evidence, rates, approvals }
  return rounds.map(factsOf(input, rounds, ids)).filter(observed).map(recordOf(input))
}
