import { CROSS_PHASE, POST_RUN, REFINE, promptSidecar } from './shared.mjs'

export const completionRules = [
  // -- Post-run (cost + suggestions; documented but not present in every run) --
  [/^cost_report\.(md|json)$/, () => ({
    stageId: POST_RUN,
    typeLabel: 'Cost report aggregated from cost_events.jsonl',
    agentHint: '',
    promptRef: '',
  })],
  [/^improvement_suggestions\.md$/, () => ({
    stageId: POST_RUN,
    typeLabel: 'improvement-suggester output',
    agentHint: 'improvement-suggester',
    promptRef: '',
  })],

  // -- Final plan + refine pipeline ---------------------------------------------
  [/^qa_plan_final\.(md|xmind|xmindmark)$/, () => ({
    stageId: 'phase7',
    typeLabel: 'Promoted final plan / mind-map export (current — may reflect a later --refine run, not just the original Phase 7 promotion)',
    agentHint: '',
    promptRef: '',
  })],
  [/^qa_plan_final_\d{8}_\d{6}Z\.xmind(mark)?$/, () => ({
    stageId: REFINE,
    typeLabel: 'Mind-map export snapshot taken at refine time',
    agentHint: '',
    promptRef: '',
  })],
  [/^qa_plan_final_pre-refine_\d{8}_\d{6}Z\.md$/, () => ({
    stageId: REFINE,
    typeLabel: 'qa_plan_final.md content immediately before --refine applied changes',
    agentHint: '',
    promptRef: '',
  })],
  [/^refine_evidence_manifest\.json$/, () => ({
    stageId: REFINE,
    typeLabel: 'Baseline evidence manifest so later --refine runs can detect evidence drift',
    agentHint: '',
    promptRef: '',
  })],
  [/^refine_dispositions\.json\.prompt\.txt$/, () => ({
    stageId: REFINE,
    typeLabel: 'Prompt for qa-refine-diff per-scenario dispositions',
    agentHint: 'qa-refine-diff',
    promptRef: '',
  })],
  [/^refine_dispositions_pre-refine_\d{8}_\d{6}Z\.json$/, () => ({
    stageId: REFINE,
    typeLabel: 'refine_dispositions.json snapshot from the last --refine run (add/merge-into/supersede/no-change)',
    agentHint: 'qa-refine-diff',
    promptRef: '',
  })],
  [/^refine_spine_resolution\.json\.prompt\.txt$/, () => ({
    stageId: REFINE,
    typeLabel: 'Prompt for the --refine spine re-resolution pass',
    agentHint: 'qa-spine-resolver',
    promptRef: '',
  })],
  [/^refine_spine_resolution_pre-refine_\d{8}_\d{6}Z\.json$/, () => ({
    stageId: REFINE,
    typeLabel: 'Spine re-resolution result from the last --refine run',
    agentHint: 'qa-spine-resolver',
    promptRef: '',
  })],

  // -- manifests ------------------------------------------------------------------
  // Ground truth for agentHint is read directly off the real .orch-* manifest
  // filenames in the BCIN-8194 run (not inferred) — the KEY infix (BCIN-8194)
  // will differ on other runs, so this table is matched loosely below by
  // stripping the digits/issue-key before lookup would be over-engineering for
  // a two-target skill; instead we fall back to '' (unknown agent) when this
  // run's exact filename isn't one of the ones we've observed on disk.
  [/^\.orch-.*-manifest\.json$/, (match) => {
    const base = match.input
    const phaseMap = { '0_5': 'phase0_5', '1': 'phase1', '2_5': 'phase2_5', '3': 'phase3', '4_5': 'phase4_5', '4a': 'phase4a', '4b': 'phase4b', '5a': 'phase5a', '5b': 'phase5b', '6': 'phase6', '7': 'phase7' }
    const manifestAgent = {
      '.orch-phase0_5-ux-access-probe-BCIN-8194-manifest.json': 'uxAccessProbe.mjs (browser probe)',
      '.orch-phase1-manifest.json': 'general-purpose x4 (jira/confluence/github/figma source-family, parallel)',
      '.orch-phase2_5-spine-BCIN-8194-manifest.json': 'qa-spine-resolver',
      '.orch-phase3-phase3-manifest.json': 'general-purpose (phase3 sub-agent)',
      '.orch-phase4_5-xf-audit-BCIN-8194-r1-manifest.json': 'qa-xf-auditor',
      '.orch-phase4a-phase4a-manifest.json': 'general-purpose (phase4a sub-agent)',
      '.orch-phase4b-phase4b-manifest.json': 'general-purpose (phase4b sub-agent)',
      '.orch-phase5a-phase5a-manifest.json': 'qa-reviewer -> qa-refactor loop',
      '.orch-phase5b-phase5b-manifest.json': 'qa-reviewer -> qa-refactor loop',
      '.orch-phase6-phase6-manifest.json': 'general-purpose (phase6 sub-agent)',
      '.orch-phase7-qa-dep-classifier-manifest.json': 'qa-dep-classifier',
      '.orch-refine-refine-BCIN-8194-manifest.json': 'qa-refine-diff',
      '.orch-refine-refine-spine-BCIN-8194-manifest.json': 'qa-spine-resolver (re-resolve)',
    }
    const phaseToken = base.match(/phase(0_5|4_5|2_5|4a|4b|5a|5b|1|2|3|6|7)/)
    const stageId = base.startsWith('.orch-refine') ? REFINE : (phaseToken ? phaseMap[phaseToken[1]] : CROSS_PHASE)
    return {
      stageId: stageId || CROSS_PHASE,
      typeLabel: 'Subagent dispatch record (task/prompt sent to spawn the phase’s subagent(s))',
      agentHint: manifestAgent[base] || '',
      promptRef: '',
    }
  }],

  // -- Cross-phase bookkeeping ------------------------------------------------------
  [/^cost_events\.jsonl$/, () => ({
    stageId: CROSS_PHASE,
    typeLabel: 'Cost-tracker hook event stream (open/close/fail/start/end for every phase + LLM call)',
    agentHint: 'costTrackerHook.mjs',
    promptRef: '',
  })],
  [/^run\.json$/, () => ({
    stageId: CROSS_PHASE,
    typeLabel: 'Orchestrator run-state ledger (timestamps, spawn_history)',
    agentHint: '',
    promptRef: '',
  })],
  [/^task\.json$/, () => ({
    stageId: CROSS_PHASE,
    typeLabel: 'Orchestrator task-state ledger (round/attempt counters, phase status)',
    agentHint: '',
    promptRef: '',
  })],

  // -- generic .prompt.txt fallback (a parent classification rule is missing) ---
  [/\.prompt\.txt$/, () => ({
    stageId: CROSS_PHASE,
    typeLabel: 'Prompt sidecar file - parent artifact classification rule missing (REVIEW: add a rule for this artifact)',
    agentHint: '',
    promptRef: '',
  })],
]
