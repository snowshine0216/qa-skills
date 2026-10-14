// Final-plan-layering contract: validates that the final draft preserves the
// canonical top-layer/subcategory/scenario hierarchy (no compressed
// arrow-chain steps, no non-canonical top layer, a minimum
// scenario count per canonical layer when requested), and that every
// required coverage-ledger analog gate row is referenced in a scenario-layer
// bullet. Extracted from qaPlanValidators.mjs (Batch 3B) — the per-block loop
// is split into collectFinalLayeringBlockFailures to keep the main function
// under the 50-line limit.

import { collectRequiredAnalogRowIds } from '../coveragePreservation/coverageLedger.mjs';
import { normalizeContent, stripHtmlComments } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { bulletLines, bulletIndent, nestedBlocks } from '../qaPlanGrammar/qaPlanBulletGrammar.mjs';
import { CANONICAL_TOP_LAYERS, STANDARD_QA_CHECKLIST_SECTIONS } from './canonicalLayeringConstants.mjs';
import { isEmptyLayerWithReason } from './planTreeCheck.mjs';
import { escapeRegex } from '../qaPlanGrammar/regexEscape.mjs';

function collectFinalLayeringBlockFailures(content, blocks, minScenariosPerCanonical) {
  const failures = [];
  for (const block of blocks) {
    const isStandardChecklist = STANDARD_QA_CHECKLIST_SECTIONS.includes(block.title) || block.title === 'UI Responsive';
    if (isStandardChecklist) {
      continue;
    }
    const isCanonical = CANONICAL_TOP_LAYERS.includes(block.title);
    // ADR 0037: an empty canonical layer with a written reason is valid.
    if (isCanonical && isEmptyLayerWithReason(block.lines)) continue;
    const subcategoryLines = block.lines.filter((line) => bulletIndent(line) === 4);
    const scenarioLines = block.lines.filter((line) => bulletIndent(line) === 8);
    const hasSubcategoryLayer = subcategoryLines.some((line) => !/<P\d+>/i.test(line));
    const hasScenarioLayer = scenarioLines.some((line) => /<P\d+>/i.test(line));
    if (isCanonical && (!hasSubcategoryLayer || !hasScenarioLayer)) {
      failures.push(`Final draft top layer "${block.title}" must preserve the subcategory layer and scenario layer.`);
    }
    // ADR 0037: no escape hatch — a non-canonical top layer always fails.
    if (!isCanonical) {
      failures.push(`Final draft uses non-canonical top-layer label: ${block.title}`);
    }

    // Gap #5: minimum scenario count per canonical layer
    if (isCanonical && typeof minScenariosPerCanonical === 'number' && minScenariosPerCanonical > 0) {
      const scenarioCount = scenarioLines.length;
      if (scenarioCount < minScenariosPerCanonical) {
        failures.push(
          `Final draft top layer "${block.title}" has ${scenarioCount} scenario line(s) but requires at least ${minScenariosPerCanonical}.`
        );
      }
    }
  }
  return failures;
}

export function validateFinalLayering(content, options = {}) {
  const failures = [];
  const { minScenariosPerCanonical, coverageLedger } = options;

  if (stripHtmlComments(content).includes('->')) {
    failures.push('Final draft must not contain compressed arrow-chain steps.');
  }

  const blocks = nestedBlocks(content);
  failures.push(...collectFinalLayeringBlockFailures(content, blocks, minScenariosPerCanonical));

  // Gap #5: coverage ledger join — required analog rows must appear in scenario-layer (indent-8) bullets
  if (coverageLedger) {
    const requiredRowIds = collectRequiredAnalogRowIds(coverageLedger.candidates || []);
    // Scenario-layer lines are indent-8 bullets only
    const scenarioLayerLines = bulletLines(content).filter((line) => bulletIndent(line) === 8);
    const scenarioLayerText = scenarioLayerLines.join('\n');
    for (const rowId of requiredRowIds) {
      // Use ID-safe check: rowId must not be followed by a digit (prevents BCIN-7 matching BCIN-77)
      const rowIdRe = new RegExp(escapeRegex(rowId) + '(?![0-9])');
      if (!rowIdRe.test(scenarioLayerText)) {
        failures.push(`Required analog gate row "${rowId}" is not referenced in any scenario-layer (indent-8) bullet.`);
      }
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}
