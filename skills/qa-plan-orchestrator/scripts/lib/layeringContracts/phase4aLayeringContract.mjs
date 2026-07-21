// Final-plan-layering contract: validates a Phase 4a subcategory draft stays
// below the canonical top-layer grouping, contains no compressed arrow-chain
// steps, has a scenario layer under every subcategory block, and (when
// requested) traces support/deep-research evidence and specific topics.
// Extracted from qaPlanValidators.mjs (Batch 3B) — the options-driven trace
// checks are split into collectPhase4aTraceFailures to keep
// validatePhase4aSubcategoryDraft under the 50-line function limit.

import { normalizeContent, stripHtmlComments, stripSection, stripSelfCheckSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { bulletIndent, topLevelBullets, nestedBlocks } from '../qaPlanGrammar/qaPlanBulletGrammar.mjs';
import { CANONICAL_TOP_LAYERS } from './canonicalLayeringConstants.mjs';

function collectPhase4aTraceFailures(sanitizedNormalized, options) {
  const failures = [];
  if (options.requireSupportTrace && !/supporting_issue_summary_/i.test(sanitizedNormalized)) {
    failures.push('Phase 4a draft is missing support trace evidence for supporting_issue_summary_<feature-id>.md.');
  }
  if (options.requireResearchTrace && !/deep_research_(synthesis|tavily|confluence)_/i.test(sanitizedNormalized)) {
    failures.push('Phase 4a draft is missing research trace evidence for deep research artifacts.');
  }
  for (const topic of options.requiredTopics || []) {
    if (topic === 'report_editor_workstation_functionality' && !/workstation/i.test(sanitizedNormalized)) {
      failures.push('Phase 4a draft is missing explicit coverage or exclusion for report_editor_workstation_functionality.');
    }
    if (topic === 'report_editor_library_vs_workstation_gap' && !/library\s+vs\s+workstation|library-vs-workstation/i.test(sanitizedNormalized)) {
      failures.push('Phase 4a draft is missing explicit coverage or exclusion for report_editor_library_vs_workstation_gap.');
    }
  }
  return failures;
}

export function validatePhase4aSubcategoryDraft(content) {
  const options = arguments[1] || {};
  const failures = [];
  const warnings = [];
  // Defensively strip any leaked self-check section before scanning structure —
  // the agent's pre-flight checklist sometimes ends up in the output draft and its
  // bullets would otherwise be mis-classified as orphan subcategories.
  const sanitizedContent = stripSelfCheckSection(content)
  if (sanitizedContent !== normalizeContent(content)) {
    // Surface the strip so a leaked checklist doesn't silently propagate into later
    // phases (the final plan should never contain the agent's pre-flight checklist).
    warnings.push(
      'Phase 4a draft contained a leaked self-check section that was stripped before validation. Remove the `## Final Self-Check` / `## Self-Check` / `## Pre-Flight Check` section from the draft on disk so it does not propagate to later phases.',
    );
  }
  const topLayers = topLevelBullets(sanitizedContent);
  const leaked = topLayers.filter((label) => CANONICAL_TOP_LAYERS.includes(label));
  if (leaked.length > 0) {
    failures.push(`Phase 4a must stay below canonical top-layer grouping. Found: ${leaked.join(', ')}`);
  }
  if (stripHtmlComments(sanitizedContent).includes('->')) {
    failures.push('Phase 4a draft still contains compressed arrow-chain steps.');
  }

  // Strip the Explicit Exclusions section before checking for scenario layers —
  // exclusion bullets are prose items with no nested scenario content by design.
  const contentWithoutExclusions = stripSection(sanitizedContent, '## Explicit Exclusions')
  const blocks = nestedBlocks(contentWithoutExclusions);
  if (blocks.length === 0) {
    failures.push('Phase 4a draft must contain at least one subcategory block.');
  }
  for (const block of blocks) {
    const hasScenarioLayer = block.lines.some((line) => bulletIndent(line) === 4);
    if (!hasScenarioLayer) {
      failures.push(`Phase 4a block "${block.title}" is missing a scenario layer.`);
    }
  }

  const sanitizedNormalized = normalizeContent(sanitizedContent);
  failures.push(...collectPhase4aTraceFailures(sanitizedNormalized, options));

  return { ok: failures.length === 0, failures, warnings };
}
