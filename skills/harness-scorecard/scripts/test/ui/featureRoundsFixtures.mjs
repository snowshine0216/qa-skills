// Task-metric rows for the Cost by feature → round API and status tests. Pure data, shaped like
// readers/taskmetrics/rows.mjs output: a priced plan round, test run (no gate clock) and explore run (X7b) for BCIN-6386, an unavailable
// plan round for BCIN-1140.
const source = { kind: 'taskmetrics', ref: 't', hash: null, readAt: '2026-11-26T00:00:00Z' }
const step = (name, group, usd, machine = null) => ({ name, group, phase: null, status: 'ok', llm_cost_usd: usd, tokens: 100, ai_seconds: 10, wall_seconds: 10, machine_seconds: machine })

const row = (id, date, facts) => ({
  id: `task-metric:${facts.skill}:${id}`, lane: 'task-metric', date, project: null, view: null, job: null, model: 'm', source,
  facts: {
    pipeline: 'unknown', platformVersion: null, attempt: 1, attempts: [], costSource: 'transcript', elapsedSeconds: 100, humanMinutes: 1,
    agentVerdict: 'skeleton', referenceVerdict: null, evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    tcId: null, build: null, parentBuild: null, decision: null, harnessVersion: '0.2.0', gateWallSeconds: 60, ...facts,
  },
})

export const featureRoundRows = Object.freeze([
  row('plan_round:BCIN-6386-formal:r1', '2026-11-26', {
    skill: 'qa-test-plan', taskType: 'plan_round', runId: 'BCIN-6386-formal', roundId: 'BCIN-6386@plan-r1', jiraKey: 'BCIN-6386', costUsd: 11.25,
    steps: [step('sources', 'agent', 10), step('model-run', 'tla', 1.25, 37)], context: { folder: 'BCIN-6386-formal', unstamped_activity: 0 },
  }),
  row('test_run:20261126-0952', '2026-11-26', {
    skill: 'qa-test-run', taskType: 'test_run', runId: '20261126-0952', roundId: 'BCIN-6386@run-20261126-0952', jiraKey: 'BCIN-6386', costUsd: 4,
    agentVerdict: 'finished', gateWallSeconds: null, steps: [step('coordinator', 'agent', 4)], context: { jira_key: 'BCIN-6386', unstamped_activity: 0 },
  }),
  row('explore_run:20261127-101500', '2026-11-27', {
    skill: 'qa-test-explore', taskType: 'explore_run', runId: '20261127-101500', roundId: 'BCIN-6386@explore-20261127-101500', jiraKey: 'BCIN-6386', costUsd: 2.5,
    agentVerdict: 'ok', gateWallSeconds: null, steps: [step('coordinator', 'agent', 2.5), step('bombadil', 'machine', 0, 3324)],
    context: { jira_key: 'BCIN-6386', replays: 2, candidates: 1, bombadil_only: 1, triaged: 3, live_minutes: 55.4, unstamped_activity: 0 },
  }),
  row('plan_round:BCIN-1140-android:r1', '2026-11-20', {
    skill: 'qa-test-plan', taskType: 'plan_round', runId: 'BCIN-1140-android', roundId: 'BCIN-1140@plan-r1', jiraKey: null, costUsd: null,
    costSource: 'unavailable', steps: null, context: { folder: 'BCIN-1140-android', unstamped_activity: 2 },
  }),
])
