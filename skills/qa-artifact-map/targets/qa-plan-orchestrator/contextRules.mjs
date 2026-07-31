const CONTEXT_PHASE_RULES = [
  [/^context\/checkpoint_audit_.*\.md$/, 'phase5b', ''],
  [/^context\/checkpoint_delta_.*\.md$/, 'phase5b', ''],
  [/^context\/confluence_design_.*\.md$/, 'phase1', ''],
  [/^context\/coverage_ledger_.*\.json$/, 'phase3', ''],
  [/^context\/coverage_ledger_.*\.md$/, 'phase3', ''],
  [/^context\/design_contracts_.*\.md$/, 'phase1', ''],
  // MISMATCH-CORRECTED: context/artifact_lookup_<KEY>.md self-reports these
  // three as "Phase 1". Per the workflow doc, the duplicate-gate table
  // (overlap >= 0.6) is built into the Phase 5a prompt, so r1/r2/r3 mirror the
  // Phase 5a review rounds, not Phase 1.
  [/^context\/duplicate_candidates_.*_r\d+\.md$/, 'phase5a', "MISMATCH-CORRECTED: artifact_lookup self-reports 'Phase 1'; per the workflow doc the duplicate-gate table is built into the Phase 5a prompt, so this mirrors the Phase 5a review round."],
  [/^context\/evidence_state_.*\.json$/, 'phase1', ''],
  [/^context\/figma_metadata_.*\.md$/, 'phase1', ''],
  [/^context\/gesture_lint_.*\.md$/, 'phase1', ''],
  [/^context\/github_diff_.*\.md$/, 'phase1', ''],
  [/^context\/github_traceability_.*\.md$/, 'phase1', ''],
  [/^context\/jira_issue_.*\.md$/, 'phase1', ''],
  [/^context\/jira_related_issues_.*\.md$/, 'phase1', ''],
  // MISMATCH-CORRECTED: self-reports "Phase 1"; this file's own header text
  // ("The previous phase5a round failed post-validation...") is written by the
  // Phase 5a retry loop.
  [/^context\/phase5a_round_feedback\.md$/, 'phase5a', "MISMATCH-CORRECTED: artifact_lookup self-reports 'Phase 1'; file content is the Phase 5a retry loop's own feedback, not a Phase 1 artifact."],
  [/^context\/request_fulfillment_.*\.(json|md)$/, 'phase1', ''],
  [/^context\/review_delta_.*\.md$/, 'phase5a', ''],
  [/^context\/review_notes_.*\.md$/, 'phase5a', ''],
  [/^context\/risk_traceability_.*\.json$/, 'phase1', ''],
  [/^context\/supporting_issue_request_.*\.md$/, 'phase1', ''],
  // MISMATCH-CORRECTED: self-reports "Phase 1"; filename and content are Phase
  // 5a validator failure detail.
  [/^context\/validator_feedback_phase5a_.*\.md$/, 'phase5a', "MISMATCH-CORRECTED: artifact_lookup self-reports 'Phase 1'; filename and content are Phase 5a validator failure detail."],
  // MISMATCH-CORRECTED: self-reports "Phase 1"; the workflow doc states in
  // three separate places that Phase 0 (Runtime Setup) retrieves the top-5
  // wiki articles into wiki_knowledge_<KEY>.md — Phase 3/4a/4b/5a merely
  // consume it as advisory input.
  [/^context\/wiki_knowledge_.*\.md$/, 'phase0', "MISMATCH-CORRECTED: artifact_lookup self-reports 'Phase 1'; the workflow doc states Phase 0 (Runtime Setup) retrieves the wiki knowledge, later phases only consume it."],
]

// Each CONTEXT_PHASE_RULES entry becomes its own [pattern, resolver] rule, so
// there is exactly one place (the table above) that decides a context/ file's
// phase — no separate lookup step that could drift out of sync with it.
function makeContextPhaseRule([pattern, stageId, note]) {
  return [pattern, (match) => {
    const base = match.input.split('/').pop()
    const label = base.replace(/\.(md|json)$/, '')
    return {
      stageId,
      typeLabel: note ? `${label} (${note})` : label,
      agentHint: '',
      promptRef: '',
    }
  }]
}


export const contextRules = [
  // -- context/ : per-file phase rules (with MISMATCH-CORRECTED overrides) ---
  ...CONTEXT_PHASE_RULES.map(makeContextPhaseRule),

  // -- context/ : other special files ----------------------------------------
  [/^context\/artifact_lookup_.*\.md$/, () => ({
    stageId: 'phase2',
    typeLabel: 'Artifact index (scans context/, tags each file’s phase/consumption)',
    agentHint: '(none - deterministic script)',
    promptRef: '',
  })],
  [/^context\/runtime_setup_.*\.(md|json)$/, () => ({
    stageId: 'phase0',
    typeLabel: 'Runtime setup record (Jira/Confluence fetch + wiki query build)',
    agentHint: '',
    promptRef: '',
  })],
  [/^context\/validator_feedback_phase6_.*\.md$/, () => ({
    stageId: 'phase6',
    typeLabel: 'Phase 6 validator per-check failure detail (latest round)',
    agentHint: '',
    promptRef: '',
  })],
  [/^context\/phase6_round_feedback\.md$/, () => ({
    stageId: 'phase6',
    typeLabel: "Phase 6 round feedback (previous round's rejection reasons re-fed into the next attempt's prompt)",
    agentHint: '',
    promptRef: '',
  })],
  [/^context\/quality_delta_.*\.md$/, () => ({
    stageId: 'phase6',
    typeLabel: 'Before/after quality delta claim, checked by the phase6_quality_delta validator',
    agentHint: '',
    promptRef: '',
  })],
  [/^context\/finalization_record_.*\.md$/, () => ({
    stageId: 'phase7',
    typeLabel: 'Finalization record (context/ copy - see also root finalization_record.json)',
    agentHint: '',
    promptRef: '',
  })],
  [/^context\/sibling_plans_.*\/generations\//, () => ({
    stageId: 'phase1',
    typeLabel: 'Sibling-plan hydrated page/XMind (deterministic retrieval, no LLM ranking)',
    agentHint: '',
    promptRef: '',
  })],
  [/^context\/sibling_plans_.*\/_fetch\.json$/, () => ({
    stageId: 'phase1',
    typeLabel: 'Sibling-plan generation manifest (schema v2, atomic publish) - read by Phase 2.5, never globbed',
    agentHint: '',
    promptRef: '',
  })],
  [/^context\/figma_frames\//, () => ({
    stageId: 'phase1',
    typeLabel: 'Figma/UX evidence screenshot',
    agentHint: '',
    promptRef: '',
  })],

]
