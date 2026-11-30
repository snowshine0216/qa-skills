// One qa-task-metrics/v1 `explore_run` record per qa-test-explore run (X7a). PURE, no I/O.
// summary: the run's summary.json (qa-test-explore-run/v1, valid); triage: triage.json or null;
// sessions: the run's own stamps in time order, [{ sessionId, runtime, startedAt, endedAt, usage }], usage null
//   (no transcript, another runtime) or { main, active, subagents: [{ task, usage, active }] } clipped to the window;
// effort: effortOf(the run's qa-test-explore effort entries); activity: ISO times of agent work (summary
//   startedAt / endedAt, effort entry times). One unmeasured or unpriced session, or activity outside every stamp
//   window (context.unstamped_activity), makes the record unavailable: every cost null, never $0.
// Bombadil is a `machine` step, not `pbt`: the scorecard sums pbt steps as plan-time PBT (qa-test-plan). Its seconds
// are the invocation live minutes (setup, Bombadil runs, replays, postflight), not Bombadil time alone.
import { joinEfforts } from '../../../../../lib/task-metrics/thinkingEffort.mjs';
import { withStepIdentity } from '../../../../../lib/task-metrics/stepIdentity.mjs';
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs';
import { costSourceOf } from '../../../../../lib/task-metrics/costSource.mjs';
import { SCHEMA } from '../../../../../lib/task-metrics/schema.mjs';
import { unstampedCount } from '../../../../../lib/task-metrics/unstamped.mjs';
import { allEntries, exploreAttemptsOf, topModelOf } from './attempts.mjs';
import { exploreContextOf } from './context.mjs';
import { exploreStepsOf } from './steps.mjs';

export const SKILL = 'qa-test-explore';
export const TASK_TYPE = 'explore_run';
const NO_EFFORT = Object.freeze({ minutes: 0, byActivity: {} });
const NO_EVALUATION = Object.freeze({ outcome_correct: null, evidence_sufficient: null, failure_category: null });

const sum = values => values.reduce((a, b) => a + b, 0);

const recordModelOf = (sessions, rates) => {
  const usages = sessions.map(s => s.usage).filter(Boolean);
  return topModelOf(usages.flatMap(u => u.main), rates) ?? topModelOf(usages.flatMap(allEntries), rates)
    ?? usages.map(u => u.sessionModel).find(Boolean) ?? 'unknown';
};

const costOf = (sessions, activity, attempts) => {
  const unstamped = unstampedCount(sessions, activity);
  const source = unstamped > 0 ? 'unavailable' : costSourceOf(attempts);
  return { unstamped, source, unavailable: source === 'unavailable' };
};

const identityOf = (summary, harnessVersion) => ({
  schema: SCHEMA, skill: SKILL, task_id: `${TASK_TYPE}:${summary.runId}`, run_id: summary.runId, task_type: TASK_TYPE,
  harness_version: harnessVersion, product_area: 'unknown', build_id: summary.inputs?.build ?? null, platform_version: null,
  agent_verdict: summary.status, reference_verdict: null, round_id: `${summary.key ?? summary.inputs?.envId}@explore-${summary.runId}`,
});

/** → one qa-task-metrics/v1 explore_run record (see the header for the input shapes). */
export function buildExploreRunRecord({
  summary, triage = null, sessions = [], effort = null, activity = [], harnessVersion, recordedAt, evidence = [], rates = LLM_RATE_AUTHORITY,
}) {
  const human = effort ?? NO_EFFORT;
  const measured = exploreAttemptsOf({ sessions, status: summary.status, activity, rates });
  const { unstamped, source, unavailable } = costOf(sessions, activity, measured);
  const attempts = unavailable ? measured.map(a => ({ ...a, llm_cost_usd: null })) : measured;
  const elapsed = sum(attempts.map(a => a.elapsed_seconds));
  const model = recordModelOf(sessions, rates);
  const identity = { model, effort: joinEfforts(attempts.map(a => a.thinking_effort)) };
  return {
    ...identityOf(summary, harnessVersion), model, evidence: [...evidence],
    attempt: attempts.length, attempts, human_intervention_minutes: human.minutes, elapsed_seconds: elapsed,
    llm_cost_usd: unavailable ? null : sum(attempts.map(a => a.llm_cost_usd)), llm_cost_source: source,
    evaluation: { ...NO_EVALUATION },
    steps: withStepIdentity(exploreStepsOf({ sessions, elapsed, liveMinutes: summary.liveMinutes, unavailable, rates }), identity),
    context: exploreContextOf({ summary, triage, sessionCount: sessions.length, unstamped, effort: human }),
    recorded_at: recordedAt,
  };
}
