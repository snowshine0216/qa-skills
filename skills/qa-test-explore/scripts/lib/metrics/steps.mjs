// The explore_run steps (X7a). PURE. `coordinator` (group agent): every session's main thread, wall time = the
// attempts' elapsed time. `improver` (group subagent): the qa-test-explore-improver subagents, matched by their task
// text (the improve manifest's task names improve/input.json and improve/proposals.md; the agent name or the
// `improve:<runId>` label match too). `subagents` (group subagent): every other subagent. `bombadil` (group machine,
// not pbt: the scorecard sums pbt steps as plan-time PBT): no LLM cost, the invocation live minutes (summary
// liveMinutes: setup, Bombadil runs, replays, postflight; runs[].minutes are planned, not measured) as wall and machine
// seconds. Agent steps price the same entries as the attempts, so the step costs sum to the record cost.
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs';
import { usageStepOf } from '../../../../../lib/task-metrics/usageStep.mjs';

const IMPROVER_TASK = /qa-test-explore-improver|\bimprove:|\bimprove\/(?:input\.json|proposals\.md)\b/;

/** subagent task text → whether it is the improver's. */
export const isImproverTask = task => typeof task === 'string' && IMPROVER_TASK.test(task);

const mergedStep = (name, subagents, rates) => usageStepOf({
  name, group: 'subagent', rates, entries: subagents.flatMap(s => s.usage ?? []), activeLists: subagents.map(s => s.active ?? null),
});

const subagentStepsOf = (subagents, rates) => {
  const improver = subagents.filter(s => isImproverTask(s.task));
  const rest = subagents.filter(s => !isImproverTask(s.task));
  return [...(improver.length ? [mergedStep('improver', improver, rates)] : []), ...(rest.length ? [mergedStep('subagents', rest, rates)] : [])];
};

const bombadilStep = (liveMinutes, unavailable) => {
  const seconds = Math.round(liveMinutes * 60);
  return { name: 'bombadil', group: 'machine', llm_cost_usd: unavailable ? null : 0, tokens: 0, ai_seconds: null, wall_seconds: seconds, machine_seconds: seconds };
};

// A cost is null on an unavailable record; tokens and AI time are null when a session went unmeasured.
const masked = ({ unavailable, partial }) => step => ({
  ...step, llm_cost_usd: unavailable ? null : step.llm_cost_usd, ...(partial ? { tokens: null, ai_seconds: null } : {}),
});

/** sessions, elapsed (seconds), liveMinutes, unavailable → the record steps. */
export function exploreStepsOf({ sessions, elapsed, liveMinutes, unavailable, rates = LLM_RATE_AUTHORITY }) {
  const usages = sessions.map(s => s.usage).filter(Boolean);
  const coordinator = usageStepOf({
    name: 'coordinator', group: 'agent', rates, wallSeconds: elapsed,
    entries: usages.flatMap(u => u.main), activeLists: usages.map(u => u.active ?? null),
  });
  const partial = sessions.length === 0 || usages.length < sessions.length;
  const agentSteps = [coordinator, ...subagentStepsOf(usages.flatMap(u => u.subagents), rates)].map(masked({ unavailable, partial }));
  return [...agentSteps, bombadilStep(liveMinutes, unavailable)];
}
