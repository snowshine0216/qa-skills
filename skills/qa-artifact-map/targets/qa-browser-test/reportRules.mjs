import { CROSS_STAGE } from './shared.mjs'

export const reportRules = [
  [/^cost_report\.(json|md)$/, () => ({
    stageId: 'stage7',
    typeLabel: 'Aggregated cost report (from events.jsonl usage records)',
    agentHint: '',
    promptRef: '',
  })],

  // == Stage 8: Final Report =============================================================
  [/^final_report\.md$/, () => ({
    stageId: 'stage8',
    typeLabel: 'Final consolidated run report',
    agentHint: 'qa-run-summarizer',
    promptRef: '',
  })],
  [/^spawn_manifest_final_report\.json$/, () => ({
    stageId: 'stage8',
    typeLabel: 'Dispatch manifest for qa-run-summarizer',
    agentHint: 'qa-run-summarizer',
    promptRef: '',
  })],
  [/^\.task_final_report\.md$/, () => ({
    stageId: 'stage8',
    typeLabel: 'Persisted dispatch task text for qa-run-summarizer (v1 run layout)',
    agentHint: 'qa-run-summarizer',
    promptRef: '',
  })],

  // == Stage 8.6: Re-verification Report =================================================
  [/^reverification_data\.json$/, () => ({
    stageId: 'stage8_6',
    typeLabel: 'Join sidecar of per-scenario artifacts (redacted), input to qa-repro-reporter',
    agentHint: '',
    promptRef: '',
  })],
  [/^reverification_report\.md$/, () => ({
    stageId: 'stage8_6',
    typeLabel: 'Per-scenario re-verification dossiers (fail/blocked)',
    agentHint: 'qa-repro-reporter',
    promptRef: '',
  })],
  [/^spawn_manifest_repro_report\.json$/, () => ({
    stageId: 'stage8_6',
    typeLabel: 'Dispatch manifest for qa-repro-reporter',
    agentHint: 'qa-repro-reporter',
    promptRef: '',
  })],
  [/^\.task_repro_report\.md$/, () => ({
    stageId: 'stage8_6',
    typeLabel: 'Persisted dispatch task text for qa-repro-reporter (v1 run layout)',
    agentHint: 'qa-repro-reporter',
    promptRef: '',
  })],

  // == Stage 8.5: Suggestion Generation ====================================================
  [/^improvement_suggestions\.md$/, () => ({
    stageId: 'stage8_5',
    typeLabel: 'Ranked, actionable improvement suggestions',
    agentHint: 'improvement-suggester',
    promptRef: '',
  })],
  [/^spawn_manifest_suggestion\.json$/, () => ({
    stageId: 'stage8_5',
    typeLabel: 'Dispatch manifest for improvement-suggester',
    agentHint: 'improvement-suggester',
    promptRef: '',
  })],

  // == Stage 9: GitHub Issues ================================================================
  [/^github_issues_filed\.json$/, () => ({
    stageId: 'stage9',
    typeLabel: 'Filed GitHub issues record',
    agentHint: '',
    promptRef: '',
  })],

  // == Cross-stage bookkeeping ================================================================
  [/^events\.jsonl$/, () => ({
    stageId: CROSS_STAGE,
    typeLabel: 'Cost/usage event stream (per-call token usage across every stage)',
    agentHint: '',
    promptRef: '',
  })],
  [/^run_usage\.json$/, () => ({
    stageId: CROSS_STAGE,
    typeLabel: 'Aggregated run-level token usage summary',
    agentHint: '',
    promptRef: '',
  })],
  [/^HANDOFF\.md$/, () => ({
    stageId: CROSS_STAGE,
    typeLabel: 'Operator session handoff note (not a pipeline-stage artifact)',
    agentHint: '',
    promptRef: '',
  })],
]
