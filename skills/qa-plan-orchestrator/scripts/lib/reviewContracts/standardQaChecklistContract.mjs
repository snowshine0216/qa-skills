// Final-plan-layering contract: validates that the always-present standard QA
// checklist sections (Platform, Upgrade, Pendo) — and, when the feature has
// UI, the conditional UI Responsive section — are present with their
// required sub-items. Extracted from qaPlanValidators.mjs (Batch 3B) — the
// original in-function closures (getSubItems/checkSubItems) are converted to
// top-level pure helpers taking blocks explicitly, to keep the main function
// under the 50-line limit while preserving the exact same failure ordering.

import { bulletIndent, topLevelBullets, nestedBlocks } from '../qaPlanGrammar/qaPlanBulletGrammar.mjs';
import {
  STANDARD_QA_CHECKLIST_SECTIONS,
  CONDITIONAL_QA_CHECKLIST_SECTIONS,
  STANDARD_QA_CHECKLIST_REQUIRED_SUBITEMS,
  CONDITIONAL_QA_CHECKLIST_REQUIRED_SUBITEMS,
} from '../layeringContracts/canonicalLayeringConstants.mjs';

function getSubItemsForSection(blocks, sectionLabel) {
  const block = blocks.find((b) => b.title === sectionLabel);
  if (!block) return new Set();
  return new Set(
    block.lines
      .filter((line) => bulletIndent(line) === 4)
      .map((line) => line.replace(/^\s*\*\s+/, '').replace(/<P\d+>/gi, '').trim())
  );
}

function collectMissingSubItemFailures(blocks, sectionLabel, requiredSubItems, context = '') {
  if (!requiredSubItems) return []; // null = any sub-item acceptable
  const present = getSubItemsForSection(blocks, sectionLabel);
  const failures = [];
  for (const required of requiredSubItems) {
    if (!present.has(required)) {
      failures.push(
        `Standard QA checklist section "${sectionLabel}" is missing required sub-item "${required}"${context}.`
      );
    }
  }
  return failures;
}

export function validateStandardQaChecklist(content, options = {}) {
  const { featureClassification, hasUi = false } = options;
  if (featureClassification !== 'user_facing') {
    return { ok: true, failures: [], warnings: [], missingSections: [] };
  }
  const failures = [];
  const missingSections = [];
  const presentTopLayers = new Set(topLevelBullets(content));
  const blocks = nestedBlocks(content);

  for (const section of STANDARD_QA_CHECKLIST_SECTIONS) {
    if (!presentTopLayers.has(section)) {
      missingSections.push(section);
      failures.push(`Standard QA checklist section "${section}" is missing from the plan.`);
    } else {
      failures.push(...collectMissingSubItemFailures(blocks, section, STANDARD_QA_CHECKLIST_REQUIRED_SUBITEMS[section]));
    }
  }

  for (const { label, condition } of CONDITIONAL_QA_CHECKLIST_SECTIONS) {
    const conditionMet = condition === 'has_ui' ? hasUi : false;
    if (conditionMet) {
      if (!presentTopLayers.has(label)) {
        missingSections.push(label);
        failures.push(`Standard QA checklist section "${label}" is missing from the plan (feature has UI).`);
      } else {
        failures.push(...collectMissingSubItemFailures(blocks, label, CONDITIONAL_QA_CHECKLIST_REQUIRED_SUBITEMS[label], ' (feature has UI)'));
      }
    }
  }

  return { ok: failures.length === 0, failures, warnings: [], missingSections };
}
