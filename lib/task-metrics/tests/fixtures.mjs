// Shared fixtures: the owner's example from SPEC D3 (with the added fields). Pure data.
export const ownerExample = () => ({
  schema: 'qa-task-metrics/v1',
  skill: 'automation-review',
  task_id: 'wdio-jenkins:AGGrid_Format:TC88963_1',
  run_id: 'grid:2026-11-26',
  task_type: 'failure_triage',
  model: 'claude-sonnet-5-5',
  harness_version: '2.0.0',
  product_area: 'grid',
  build_id: '11.6.1200.0167',
  platform_version: '11.6.1200.0167',
  agent_verdict: 'IMAGE',
  reference_verdict: null,
  evidence: ['cases/AGGrid_Format_TC88963_1.json', 'judgment/cluster-1.json'],
  round_id: 'grid@11.6.1200.0167',
  attempt: 2,
  attempts: [
    { n: 1, kind: 'judge', started_at: '2026-11-26T12:31:00+08:00', ended_at: '2026-11-26T12:33:10+08:00', outcome: 'invalid-output', model: 'claude-sonnet-5-5', elapsed_seconds: 130, llm_cost_usd: 0.31 },
    { n: 2, kind: 'judge-repair', started_at: '2026-11-26T12:35:00+08:00', ended_at: '2026-11-26T12:36:50+08:00', outcome: 'IMAGE', model: 'claude-sonnet-5-5', elapsed_seconds: 110, llm_cost_usd: 0.51 },
  ],
  human_intervention_minutes: 0,
  elapsed_seconds: 240,
  llm_cost_usd: 0.82,
  llm_cost_source: 'transcript',
  evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
  context: { pipeline: 'grid', view: 'Grid', job: 'AGGrid_Format', build: 400, tc_id: 'TC88963_1', parent_build: 'AGGrid_MultiJob_Perbuild#252' },
  recorded_at: '2026-11-26T12:40:00+08:00',
})

// The same record with no cost known (a Copilot or Codex run).
export const unavailableExample = () => {
  const base = ownerExample()
  return {
    ...base,
    llm_cost_source: 'unavailable',
    llm_cost_usd: null,
    attempts: base.attempts.map((a) => ({ ...a, llm_cost_usd: null })),
  }
}
