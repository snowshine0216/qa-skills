// Final-plan-layering contract: validates that a Phase 4b draft covers the
// canonical top-layer taxonomy (validateCanonicalLayerCompleteness) and that
// each top-layer block has both a subcategory and a scenario layer, with
// non-canonical labels requiring an adjacent exception comment
// (validatePhase4bCategoryLayering). Extracted from qaPlanValidators.mjs
// (Batch 3B).

import { normalizeContent } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { bulletIndent, topLevelBullets, topLevelBulletEntries, nestedBlocks, scenarioBlocks } from '../qaPlanGrammar/qaPlanBulletGrammar.mjs';
import { isEmptyLayerWithReason } from './planTreeCheck.mjs';
import { CANONICAL_TOP_LAYERS, ALLOWED_TOP_LAYERS, STANDARD_QA_CHECKLIST_SECTIONS } from './canonicalLayeringConstants.mjs';

export function validateCanonicalLayerCompleteness(content, { skipLayers = [] } = {}) {
  const required = CANONICAL_TOP_LAYERS.filter((layer) => !skipLayers.includes(layer));
  const present = new Set(topLevelBullets(content));
  const missing = required.filter((layer) => !present.has(layer));
  return {
    ok: missing.length === 0,
    failures: missing.map((layer) => `Canonical top-layer "${layer}" is missing from Phase 4b draft.`),
    warnings: [],
  };
}

export function validatePhase4bCategoryLayering(content) {
  const options = arguments[1] || {};
  const failures = [];
  const text = normalizeContent(content);
  const { entries } = topLevelBulletEntries(content);
  const topLayers = entries.map((entry) => entry.label);
  const canonicalTopLayers = topLayers.filter((label) => CANONICAL_TOP_LAYERS.includes(label));
  if (canonicalTopLayers.length === 0) {
    failures.push('Phase 4b must include canonical top-layer categories; output cannot stay entirely in original non-canonical grouping.');
  }

  const nonCanonicalEntries = entries.filter((entry) => !ALLOWED_TOP_LAYERS.includes(entry.label));
  // ADR 0037: no top_layer_exception escape hatch.
  const nonCanonicalLabels = nonCanonicalEntries.map((entry) => entry.label);
  if (nonCanonicalLabels.length > 0) {
    failures.push(`Phase 4b uses non-canonical top-layer labels: ${nonCanonicalLabels.join(', ')}`);
  }

  const blocks = nestedBlocks(content);
  for (const block of blocks) {
    if (STANDARD_QA_CHECKLIST_SECTIONS.includes(block.title) || block.title === 'UI Responsive') {
      continue;
    }
    // ADR 0037: an empty canonical layer with a written reason is valid.
    if (CANONICAL_TOP_LAYERS.includes(block.title) && isEmptyLayerWithReason(block.lines)) continue;
    const subcategoryLines = block.lines.filter((line) => bulletIndent(line) === 4);
    const scenarioLines = block.lines.filter((line) => bulletIndent(line) === 8);
    const hasSubcategoryLayer = subcategoryLines.some((line) => !/<P\d+>/i.test(line));
    const hasScenarioLayer = scenarioLines.some((line) => /<P\d+>/i.test(line));
    if (!hasSubcategoryLayer || !hasScenarioLayer) {
      failures.push(`Top layer "${block.title}" must contain both a subcategory layer and a scenario layer.`);
    }
  }

  if (options.requireTraceability && !/supporting_issue_summary_|deep_research_/i.test(text)) {
    failures.push('Phase 4b draft is missing support/deep-research traceability evidence.');
  }
  const requiredTopics = options.requiredTopics || [];
  if (requiredTopics.includes('report_editor_workstation_functionality')
    && requiredTopics.includes('report_editor_library_vs_workstation_gap')) {
    const scenarioText = scenarioBlocks(content).map((block) => block.toLowerCase());
    const workstationBlocks = scenarioText.filter((block) => block.includes('workstation'));
    const gapBlocks = scenarioText.filter((block) => block.includes('library vs workstation') || block.includes('library-vs-workstation'));
    const sharedBlocks = scenarioText.filter((block) => block.includes('workstation') && (block.includes('library vs workstation') || block.includes('library-vs-workstation')));
    if (workstationBlocks.length === 0 || gapBlocks.length === 0 || sharedBlocks.length === scenarioText.length) {
      failures.push('Phase 4b must preserve separate scenario coverage for Workstation functionality and the Library-vs-Workstation gap.');
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}
