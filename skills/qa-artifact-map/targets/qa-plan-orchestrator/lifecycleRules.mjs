import { CROSS_PHASE, promptSidecar } from './shared.mjs'

export const lifecycleRules = [
  // -- halt markers -------------------------------------------------------------
  [/^halt_phase5a\.md$/, () => ({
    stageId: 'phase5a',
    typeLabel: 'HALT marker written when Phase 5a hit a validator failure',
    agentHint: '',
    promptRef: '',
  })],
  [/^halt_phase6\.md$/, () => ({
    stageId: 'phase6',
    typeLabel: 'HALT marker written when Phase 6 hit a validator failure',
    agentHint: '',
    promptRef: '',
  })],
  [/^halt_phase(\w+)\.md$/, (match) => {
    const phaseMap = { '0_5': 'phase0_5', '1': 'phase1', '2_5': 'phase2_5', '3': 'phase3', '4_5': 'phase4_5', '4a': 'phase4a', '4b': 'phase4b', '5a': 'phase5a', '5b': 'phase5b', '6': 'phase6', '7': 'phase7' }
    return {
      stageId: phaseMap[match[1]] || CROSS_PHASE,
      typeLabel: `HALT marker written when phase ${match[1]} hit a validator failure`,
      agentHint: '',
      promptRef: '',
    }
  }],

  // -- Phase 2.5 coverage spine -------------------------------------------------
  [/^coverage_spine\.json$/, (match) => ({
    stageId: 'phase2_5',
    typeLabel: 'Coverage spine (current)',
    agentHint: 'qa-spine-resolver',
    promptRef: promptSidecar(match.input),
  })],
  [/^coverage_spine\.json\.prompt\.txt$/, () => ({
    stageId: 'phase2_5',
    typeLabel: 'Prompt for the coverage-spine resolver',
    agentHint: 'qa-spine-resolver',
    promptRef: '',
  })],
  [/^coverage_spine\.json\.bak-(.+)$/, (match) => ({
    stageId: 'phase2_5',
    typeLabel: `Coverage spine snapshot before '${match[1]}'`,
    agentHint: 'qa-spine-resolver',
    promptRef: '',
  })],
  [/^coverage_spine_resolution_attempts\/[^/]+\/.*-manifest\.json$/, () => ({
    stageId: 'phase2_5',
    typeLabel: 'Spine re-resolution dispatch (digest-mismatch regen path, UUID-scoped)',
    agentHint: 'qa-spine-resolver',
    promptRef: '',
  })],
  [/^coverage_spine_resolution_attempts\/[^/]+\/.*\.invalid\.json$/, () => ({
    stageId: 'phase2_5',
    typeLabel: 'Invalid resolution attempt (renamed, errors recorded; redispatch mints a new id)',
    agentHint: 'qa-spine-resolver',
    promptRef: '',
  })],
  [/^coverage_spine_resolution_attempts\/[^/]+\/.*\.json\.prompt\.txt$/, () => ({
    stageId: 'phase2_5',
    typeLabel: 'Prompt for a candidate coverage-spine resolution attempt',
    agentHint: 'qa-spine-resolver',
    promptRef: '',
  })],
  [/^coverage_spine_resolution_attempts\/[^/]+\/.*\.json$/, () => ({
    stageId: 'phase2_5',
    typeLabel: 'Candidate coverage-spine resolution, dispatched to a UUID-scoped file - never written to coverage_spine.json directly until provenance validates',
    agentHint: 'qa-spine-resolver',
    promptRef: '',
  })],

  // -- Phase 4.5 XF audit -------------------------------------------------------
  [/^xf_audit\.json$/, (match) => ({
    stageId: 'phase4_5',
    typeLabel: 'Projected XF-reservoir audit verdicts',
    agentHint: 'qa-xf-auditor',
    promptRef: promptSidecar(match.input),
  })],
  [/^xf_audit\.json\.prompt\.txt$/, () => ({
    stageId: 'phase4_5',
    typeLabel: 'Prompt for qa-xf-auditor',
    agentHint: 'qa-xf-auditor',
    promptRef: '',
  })],
  [/^xf_audit_summary\.json$/, () => ({
    stageId: 'phase4_5',
    typeLabel: 'XF audit rollup (reservoir_size/applied/skipped counts)',
    agentHint: 'qa-xf-auditor',
    promptRef: '',
  })],
  [/^xf_audit_feedback\.jsonl$/, () => ({
    stageId: 'phase5b',
    typeLabel: 'Review-overridden XF patterns, captured during Phase 5b XF reconciliation',
    agentHint: '',
    promptRef: '',
  })],
  [/^xf_feature_keyword_bag\.json$/, () => ({
    stageId: 'phase4_5',
    typeLabel: 'Keyword bag used to query the XF knowledge reservoir',
    agentHint: '',
    promptRef: '',
  })],

  // -- Phase 0.5 UX probe -------------------------------------------------------
  [/^ux_access_probe_.*\.json\.prompt\.txt$/, () => ({
    stageId: 'phase0_5',
    typeLabel: 'Prompt for the Figma auth probe decision',
    agentHint: 'uxAccessProbe.mjs',
    promptRef: '',
  })],
  [/^ux_access_probe_pre-decision_.*\.json$/, () => ({
    stageId: 'phase0_5',
    typeLabel: 'UX access probe result captured before the pass/HALT decision',
    agentHint: 'uxAccessProbe.mjs',
    promptRef: '',
  })],

  // -- Phase 7 finalization / objects ------------------------------------------
  [/^finalization_record\.json$/, () => ({
    stageId: 'phase7',
    typeLabel: 'Finalization record (promotion metadata)',
    agentHint: '',
    promptRef: '',
  })],
  [/^qa_execution_contract\.json$/, () => ({
    stageId: 'phase7',
    typeLabel: 'Execution Contract v3 sidecar',
    agentHint: '',
    promptRef: '',
  })],
  [/^objects_to_create\.json$/, () => ({
    stageId: 'phase7',
    typeLabel: 'Test-object creation manifest (inventory-reuse aware)',
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],
  [/^objects_to_create\.json\.bak-(.+)$/, (match) => ({
    stageId: 'phase7',
    typeLabel: `objects_to_create.json snapshot before '${match[1]}'`,
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],
  [/^\.staging\/objects-to-create\/classifier-output\.json$/, () => ({
    stageId: 'phase7',
    typeLabel: 'qa-dep-classifier staging output before it is promoted to objects_to_create.json',
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],
  [/^invariants\.json$/, () => ({
    stageId: 'phase0',
    typeLabel: 'Run-level invariants captured at setup',
    agentHint: '',
    promptRef: '',
  })],

]
