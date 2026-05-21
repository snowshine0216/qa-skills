// Phase 5a (section-by-section review) description builder. Lifted
// verbatim from promptBuilders.mjs as part of the phase-description
// split (PR #114 follow-up e). The byte-identical snapshot test in
// scripts/test/phaseDescriptions.byteIdentical.test.mjs guards against
// any whitespace drift introduced by this move.

export function buildPhase5aDescription({ featureId, runDir, paths }) {
  return `First, read the raw source evidence artifacts directly — ${runDir}/context/confluence_design_${featureId}.md, ${runDir}/context/jira_issue_${featureId}.md, ${runDir}/context/jira_related_issues_${featureId}.md — and count the distinct testable behaviors described. If the current draft has materially fewer scenario chains than behaviors found in source artifacts, add the missing scenarios before proceeding with the section-by-section audit.

Completeness audit rule: every ## section of every non-excluded artifact under ${runDir}/context/ must have a row in ## Section Review Checklist or ## Context Artifact Coverage Audit. Zero skip. If an artifact is excluded from review, list it in a ## Excluded Artifacts block with a one-line reason and evidence.

Begin review_notes_${featureId}.md with a ## Artifact Inventory block formatted as:

## Artifact Inventory
- artifact_lookup_${featureId}.md
  - ## Section A
  - ## Section B
- confluence_design_${featureId}.md
  - ## Overview
  - ...

One top-level bullet per artifact file, one sub-bullet per ## heading found in that file. This forces enumeration before auditing. Example: artifact_lookup has 13 sections → inventory lists 13 sub-bullets → review_notes must contain 13 coverage rows.

CONTEXT ARTIFACT COVERAGE AUDIT ROW GRANULARITY: emit ONE \`## Context Artifact Coverage Audit\` row per \`(artifact_path, ## section)\` pair enumerated in the Artifact Inventory above. Files with no \`## \` headings use \`(document)\` as the artifact_section. The validator counts rows per pair — fewer rows than the inventory contains is a hard failure.

COVERAGE PRESERVATION AUDIT COLUMN HEADER: the table header MUST be \`| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |\`. The \`disposition\` column accepts \`pass\` or \`rewrite_required\`. Do not put \`present\`/\`drift\` in the disposition column or \`pass\`/\`rewrite_required\` in \`current_round_status\` — see references/review-rubric-phase5a.md for the worked example.

SECTION REVIEW CHECKLIST FORMAT: the table header MUST be \`| section | checkpoint | status | evidence | required_action |\` with one row per canonical top-layer section. Use checkpoint tokens \`Checkpoint 1\` … \`Checkpoint 14\` (or \`supporting_context_and_gap_readiness\`). When \`status = fail\`, \`required_action\` MUST be non-empty.

BLOCKING FINDINGS ↔ REWRITE REQUESTS PAIRING: every \`BF-N\` row in \`## Blocking Findings\` MUST be paired in \`## Rewrite Requests\`. The recommended format is to use the same \`BF-N\` id as the first cell of the rewrite-request row (cleanest). The legacy required-action-substring pairing is still accepted but error-prone — prefer the BF-id form.

FINDING TIERING (Round 1 vs Round 2+): use \`## Blocking Findings\` only for items that BLOCK round 1 (validator failures, acceptance-gate violations, missing AC mappings). Recoverable taxonomy concerns, fixture rename suggestions, and missing Out-of-Scope rationale rows go in \`## Advisory Findings\` on round 1 — they may be promoted to blocking on round 2 if unresolved. See references/review-rubric-phase5a.md "Finding Tiering Policy" for the full tier table.

Then: read every intermediate context artifact already present under ${runDir}/context, audit ${runDir}/context/artifact_lookup_${featureId}.md with a section-by-section review, refactor ${paths.inputDraftPath}, and write ${runDir}/context/review_notes_${featureId}.md, ${runDir}/context/review_delta_${featureId}.md, and ${paths.outputDraftPath}. Do not remove, defer, or move a concern to Out of Scope unless source evidence or explicit user direction requires it. The pass must preserve or enrich evidence-backed coverage, self-review against the Phase 5a rubric, may do one bounded supplemental research pass when evidence is insufficient, and must end with an explicit review_delta disposition of either accept or return phase5a.

JOURNEY SYNTHESIS TABLE SYNC: if you rename or retitle any scenario while refactoring ${paths.inputDraftPath}, you MUST update every matching chain segment in the \`## Journey Synthesis Table\` in the same edit. Stale chain titles — chain segments referencing a scenario title that no longer exists in the draft — are now validator failures, not warnings. Scan every \`happy_path_chain\`, \`interruption_chain\`, and \`recovery_chain\` cell for renamed titles before writing ${paths.outputDraftPath}.

GESTURE LINT INTEGRATION: read ${runDir}/context/gesture_lint_${featureId}.md (emitted by the orchestrator before this phase runs). For every warning row in that file, add one entry under \`## Advisory Findings\` in ${runDir}/context/review_notes_${featureId}.md with finding id \`AF-GESTURE-<n>\`, citing the line number, ui_element, and leaked_token. If the gesture lint file contains \`no figma_metadata available\` or \`0 warnings\`, record that under \`## Advisory Findings\` as a single \`AF-GESTURE-0\` row noting that lint was empty or skipped (this satisfies the artifact inventory and avoids the appearance of suppression).

ACCEPTANCE CRITERIA COVERAGE AUDIT: emit a literal \`## Acceptance Criteria Coverage Audit\` section in ${runDir}/context/review_notes_${featureId}.md. Read every \`AC<N>\` row from \`## Acceptance Criteria Traceability\` in ${runDir}/context/coverage_ledger_${featureId}.md and the current draft ${paths.inputDraftPath}. For each AC, write one table row in the format \`| AC<N> | <ac_text> | mapped|unmapped|out_of_scope | <mapped_scenario_titles or em-dash> |\`. Use \`mapped\` when an EndToEnd scenario in the draft begins with \`[AC<N>]\`; use \`unmapped\` when none exists; use \`out_of_scope\` with an evidence-backed justification cell when the AC was explicitly deferred. When the coverage ledger says \`_no acceptance criteria found_\`, emit the section heading followed by \`_no acceptance criteria — gate auto-satisfied_\` and no rows.`
}
