// Final-plan-layering contract: validates that a subcategory introduced in
// Phase 4a stays under a single top layer through Phase 4b's canonical
// grouping, rather than splitting across multiple top layers. Extracted
// from qaPlanValidators.mjs (Batch 3B).

import { normalizeContent } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { STANDARD_QA_CHECKLIST_SECTIONS } from './canonicalLayeringConstants.mjs';

// Returns true when two subcategory labels are em-dash/en-dash/double-dash variants sharing a
// common prefix but differing in their suffix — these are intentionally distinct subcategories.
function areEmDashVariants(labelA, labelB) {
  const separatorRe = /\s+(?:—|–|--|-)(\s+)/;
  const matchA = separatorRe.exec(labelA);
  const matchB = separatorRe.exec(labelB);
  if (!matchA || !matchB) return false;
  const prefixA = labelA.slice(0, matchA.index).trim().toLowerCase();
  const prefixB = labelB.slice(0, matchB.index).trim().toLowerCase();
  const suffixA = labelA.slice(matchA.index + matchA[0].length).trim().toLowerCase();
  const suffixB = labelB.slice(matchB.index + matchB[0].length).trim().toLowerCase();
  return prefixA === prefixB && suffixA !== suffixB;
}

// Parse indent-4 subcategory labels from a Phase 4b block along with their indent-0 parent.
// Standard QA checklist top layers are excluded — their sub-items (Workstation, mobile clients, etc.)
// are checklist entries, not groupable subcategories.
// Returns Map<subcategoryLabel, Set<topLayerLabel>>.
function buildSubcategoryTopLayerMap(content) {
  const lines = normalizeContent(content).split('\n');
  const map = new Map();
  let currentTopLayer = null;
  let skipCurrentLayer = false;
  for (const line of lines) {
    if (/^- [^\s]/.test(line)) {
      currentTopLayer = line.replace(/^-\s+/, '').trim();
      skipCurrentLayer = STANDARD_QA_CHECKLIST_SECTIONS.includes(currentTopLayer) || currentTopLayer === 'UI Responsive';
    } else if (/^    \* /.test(line) && currentTopLayer && !skipCurrentLayer) {
      const label = line.replace(/^\s*\*\s+/, '').replace(/<P\d+>/gi, '').trim();
      if (!map.has(label)) map.set(label, new Set());
      map.get(label).add(currentTopLayer);
    }
  }
  return map;
}

// Parse indent-0 subcategory labels from a Phase 4a draft (subcategory-only, no top layers).
function extractPhase4aSubcategoryLabels(content) {
  return normalizeContent(content)
    .split('\n')
    .filter((line) => /^- [^\s]/.test(line))
    .map((line) => line.replace(/^-\s+/, '').trim())
    .filter(Boolean);
}

export function validateSubcategoryCohesion(phase4aContent, phase4bContent) {
  const failures = [];
  const splitSubcategories = [];
  const phase4aLabels = new Set(extractPhase4aSubcategoryLabels(phase4aContent));
  const subcategoryMap = buildSubcategoryTopLayerMap(phase4bContent);

  for (const [label, topLayers] of subcategoryMap.entries()) {
    if (topLayers.size <= 1) continue;
    // Only report if the label appeared in Phase 4a — subcategories introduced by Phase 4b
    // grouping are out of scope for this check.
    if (phase4aLabels.size > 0 && !phase4aLabels.has(label)) continue;
    splitSubcategories.push(label);
    failures.push(
      `Subcategory "${label}" is split across ${[...topLayers].join(', ')}. Keep entire subcategory under one top layer.`
    );
  }

  return { ok: failures.length === 0, failures, warnings: [], splitSubcategories };
}
