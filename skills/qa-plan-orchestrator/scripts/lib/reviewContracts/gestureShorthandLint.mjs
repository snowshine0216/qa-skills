// Standalone design-fidelity lint: flags a leaf step that uses a
// misleading_shorthand for a ui_element figma_metadata.md documents with an
// actual_gesture, so gesture-name drift between design and draft surfaces as
// an advisory warning. Extracted from qaPlanValidators.mjs (Batch 3B).

import { getSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractTableRows } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';

/**
 * Best-effort lint: warn when a leaf step uses a misleading_shorthand
 * for a ui_element that figma_metadata.md documents with an actual_gesture.
 * Pure function. No I/O. Never throws.
 *
 * @param {string} draftBody - The QA plan draft markdown
 * @param {string} figmaMetadataBody - Contents of figma_metadata_<id>.md
 * @returns {{warnings: Array<{line_number: number, ui_element: string, leaked_token: string, leaf_text: string}>}}
 */
export function lintGestureShorthand(draftBody, figmaMetadataBody) {
  const empty = { warnings: [] };
  if (!draftBody || !figmaMetadataBody) return empty;

  const gesturesSection = getSection(figmaMetadataBody, '## Trigger Gestures');
  if (!gesturesSection) return empty;
  if (/_no trigger gestures captured_/i.test(gesturesSection)) return empty;

  const rows = extractTableRows(gesturesSection, 3).map((cells) => ({
    ui_element: String(cells[0] || '').trim(),
    actual_gesture: String(cells[1] || '').trim(),
    misleading_shorthand: String(cells[2] || '').trim(),
  })).filter((row) => row.ui_element && row.misleading_shorthand);

  if (rows.length === 0) return empty;

  const warnings = [];
  const lines = draftBody.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const lower = raw.toLowerCase();
    for (const row of rows) {
      const elementLower = row.ui_element.toLowerCase();
      const shorthandLower = row.misleading_shorthand.toLowerCase();
      if (lower.includes(elementLower) && lower.includes(shorthandLower)) {
        warnings.push({
          line_number: i + 1,
          ui_element: row.ui_element,
          leaked_token: row.misleading_shorthand,
          leaf_text: raw.trim(),
        });
      }
    }
  }

  return { warnings };
}
