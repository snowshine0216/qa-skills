/**
 * enhancementHints.mjs — deterministic mapping from post-validator identifiers
 * to human-readable "why failed" + "how to enhance" guidance. Keys are the
 * snake_case form of the `label` argument passed to assertValidation() in
 * skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs for phase4a-phase6.
 *
 * Keep this table aligned with postValidatePhase4a/4b/5a/5b/6. The companion
 * test (enhancementHints.test.mjs) enumerates the labels and will fail loudly
 * if one is missing — that's the guardrail, not a convention.
 */

export function toSnakeCase(label) {
  return String(label).trim().toLowerCase().replace(/\s+/g, '_')
}

export const ENHANCEMENT_HINTS = {
  // ---- phase4a ----
  phase4a_round_progression: {
    why_summary: 'phase4a draft was written to an unexpected round slot (e.g. reused r1 on retry).',
    enhancement_suggestion: 'Verify task.phase4a_round is advanced before re-spawn; ensure the agent writes to the exact output_file path from the manifest.',
  },
  phase4a_subcategory_draft: {
    why_summary: 'Subcategory draft structure failed validation (missing top layer, malformed bullets, or out-of-scope placement).',
    enhancement_suggestion: 'Quote the phase4a-contract scaffold verbatim in the prompt and restate the subcategory bullet vs scenario bullet distinction.',
  },
  phase4a_draft: {
    why_summary: 'Executable-steps check failed — likely banned generic phrase or non-atomic leaf step.',
    enhancement_suggestion: 'Enumerate GENERIC_EXPECTED_RESULT_PHRASES inline in the phase4a prompt and require observable expected-result wording.',
  },
  phase4a_journey_synthesis_table: {
    why_summary: 'Agent skipped the `## Journey Synthesis Table` heading required for user_facing features.',
    enhancement_suggestion: 'Move the journey-table requirement into the phase4a prompt final checklist (not just tail prose) and show a minimal table template.',
  },

  // ---- phase4b ----
  phase4b_round_progression: {
    why_summary: 'phase4b draft was written to an unexpected round slot.',
    enhancement_suggestion: 'Verify task.phase4b_round is advanced before re-spawn and that the prompt references the new output_file path.',
  },
  phase4b_coverage_preservation: {
    why_summary: 'phase4b draft dropped or renamed scenarios that were present in the phase4a input draft.',
    enhancement_suggestion: 'Add an explicit "DO NOT DROP SCENARIOS" rule and include the full phase4a draft in the prompt for reference.',
  },
  phase4b_journey_synthesis_preservation: {
    why_summary: 'phase4b reshaped or removed the journey synthesis table that was present in the phase4a input.',
    enhancement_suggestion: 'Require the journey synthesis table to be copied through phase4b verbatim; only top-layer grouping is editable.',
  },
  phase4b_category_layering: {
    why_summary: 'Top-category grouping produced by phase4b does not follow the canonical layer rules.',
    enhancement_suggestion: 'Quote the canonical top-layer list in the prompt and require each scenario to live under exactly one canonical category.',
  },
  phase4b_canonical_layer_completeness: {
    why_summary: 'phase4b omitted a canonical category that the feature classification requires.',
    enhancement_suggestion: 'Enumerate the required canonical categories for this feature classification in the prompt and require placeholder empty categories when content is absent.',
  },
  phase4b_hierarchy: {
    why_summary: 'XMindMark hierarchy in phase4b draft has malformed indentation or nesting.',
    enhancement_suggestion: 'Show the indent rubric (top layer `-`, subcategory `    -`, scenario `        *`) inline in the prompt with a worked example.',
  },
  phase4b_executable_steps: {
    why_summary: 'Executable-steps check failed in phase4b (banned phrase or non-atomic leaf).',
    enhancement_suggestion: 'Carry forward the phase4a banned-phrase self-audit into phase4b and re-check every leaf step after top-layer grouping.',
  },
  phase4b_e2e_minimum: {
    why_summary: 'phase4b draft falls below the minimum end-to-end scenario count for this feature classification.',
    enhancement_suggestion: 'State the minimum scenarios-per-canonical-layer rule explicitly in the prompt; reference coverage_ledger.',
  },

  // ---- phase5a ----
  phase5a_context_coverage_audit: {
    why_summary: 'phase5a review_notes does not audit every required context artifact (supporting issues or deep-research topics).',
    enhancement_suggestion: 'Require review_notes to contain a `## Supporting Context Audit` section with one bullet per supporting issue and deep-research topic.',
  },
  phase5a_coverage_preservation_audit: {
    why_summary: 'phase5a review_notes does not enumerate coverage preservation from input to output draft.',
    enhancement_suggestion: 'Require a `## Coverage Preservation Audit` table listing each scenario dropped/added/renamed with justification.',
  },
  phase5a_section_review_checklist: {
    why_summary: 'phase5a review_notes is missing one or more rubric sections.',
    enhancement_suggestion: 'Paste the review-rubric-phase5a.md headings into the prompt and require a matching section for each.',
  },
  phase5a_artifact_inventory_coverage: {
    why_summary: 'phase5a review_notes did not inventory every context artifact present in runDir/context.',
    enhancement_suggestion: 'Pre-populate the artifact inventory list in the prompt from runDir/context/artifact_lookup_<featureId>.md.',
  },
  phase5a_journey_synthesis_preservation: {
    why_summary: 'phase5a output draft reshaped the journey synthesis table.',
    enhancement_suggestion: 'Treat the journey synthesis table as immutable during phase5a and state this explicitly in the prompt.',
  },
  phase5a_review_delta: {
    why_summary: 'phase5a review_delta is missing the required disposition line (accept or return phase5a).',
    enhancement_suggestion: 'Require `review_delta.md` to end with `## Final Disposition` followed by `- accept` or `- return phase5a`.',
  },
  phase5a_executable_steps: {
    why_summary: 'Executable-steps check failed in phase5a output draft.',
    enhancement_suggestion: 'Require phase5a to re-run the leaf-step audit after every refactor and include the banlist inline.',
  },
  phase5a_round_progression: {
    why_summary: 'phase5a output draft was written to an unexpected round slot.',
    enhancement_suggestion: 'Verify task.phase5a_round is advanced before re-spawn; ensure prompt includes the correct output_file.',
  },
  phase5a_acceptance_gate: {
    why_summary: 'phase5a issued an accept verdict while blocking request requirements or pack rows remain unresolved.',
    enhancement_suggestion: 'Inline the unresolved-blocking-requirements list in the prompt; forbid accept while any remain.',
  },

  // ---- phase5b ----
  phase5b_round_progression: {
    why_summary: 'phase5b draft was written to an unexpected round slot.',
    enhancement_suggestion: 'Verify task.phase5b_round is advanced before re-spawn; ensure prompt references the correct output path.',
  },
  phase5b_executable_steps: {
    why_summary: 'Executable-steps check failed in phase5b output draft.',
    enhancement_suggestion: 'Carry the banned-phrase self-audit forward to phase5b; re-run after checkpoint refactor.',
  },
  phase5b_reviewed_coverage_preservation: {
    why_summary: 'phase5b dropped or renamed scenarios versus the phase5a input draft.',
    enhancement_suggestion: 'Require an explicit coverage-diff section in checkpoint_audit; forbid scenario drops without justification.',
  },
  phase5b_journey_synthesis_preservation: {
    why_summary: 'phase5b reshaped the journey synthesis table.',
    enhancement_suggestion: 'Treat the journey synthesis table as immutable during phase5b; state this in the prompt.',
  },
  phase5b_checkpoint_audit: {
    why_summary: 'phase5b checkpoint_audit.md is missing required sections or analog-row coverage.',
    enhancement_suggestion: 'Paste the review-rubric-phase5b.md checkpoints into the prompt and require a matching section per checkpoint.',
  },
  phase5b_checkpoint_delta: {
    why_summary: 'phase5b checkpoint_delta is missing the disposition line (accept | return phase5a | return phase5b).',
    enhancement_suggestion: 'Require checkpoint_delta.md to end with `## Final Disposition` and one of the three allowed verdicts.',
  },

  // ---- phase6 ----
  phase6_round_progression: {
    why_summary: 'phase6 draft was written to an unexpected round slot.',
    enhancement_suggestion: 'Verify task.phase6_round is advanced before re-spawn; ensure prompt references the correct output path.',
  },
  phase6_reviewed_coverage_preservation: {
    why_summary: 'phase6 dropped or renamed scenarios versus the phase5b input draft.',
    enhancement_suggestion: 'Forbid scenario changes in phase6 except for final polish; state "no coverage changes" explicitly in the prompt.',
  },
  phase6_journey_synthesis_preservation: {
    why_summary: 'phase6 reshaped the journey synthesis table.',
    enhancement_suggestion: 'Treat the journey synthesis table as immutable during phase6; state this in the prompt.',
  },
  phase6_final_layering: {
    why_summary: 'Final layering check failed — canonical top layers are missing scenarios or coverage_ledger rows are unreferenced.',
    enhancement_suggestion: 'Show the coverage_ledger rows in the prompt and require each row to map to at least one scenario in the final draft.',
  },
  phase6_executable_steps: {
    why_summary: 'Executable-steps check failed in phase6 final draft.',
    enhancement_suggestion: 'Require phase6 final-polish pass to re-run the banned-phrase and atomic-step audits before returning.',
  },
  phase6_hierarchy: {
    why_summary: 'XMindMark hierarchy in phase6 final draft has malformed indentation or nesting.',
    enhancement_suggestion: 'Show the indent rubric inline and require XMindMark-validator-clean output as part of the final checklist.',
  },
  phase6_e2e_minimum: {
    why_summary: 'phase6 final draft falls below the minimum end-to-end scenario count.',
    enhancement_suggestion: 'State the per-canonical-layer minimum explicitly; require journey synthesis table presence for user_facing.',
  },
  phase6_quality_delta: {
    why_summary: 'quality_delta.md is missing required sections (deep-research coverage, pack-backed preservation, or before/after).',
    enhancement_suggestion: 'Paste the quality_delta template into the prompt with a worked example showing each required section.',
  },
}

export function getHint(validatorName) {
  const hit = ENHANCEMENT_HINTS[validatorName]
  if (hit) return hit
  return {
    why_summary: `Validator "${validatorName}" failed. See post-validation record for specific excerpts.`,
    enhancement_suggestion: 'No targeted enhancement hint — inspect the draft and validator output manually, then add an entry to enhancementHints.mjs.',
  }
}
