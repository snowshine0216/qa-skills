// Source-accounting contract: validates the ## Scenario Mapping Table
// (coverage-ledger accounting of scenario-id-to-candidate mappings) and
// wraps validatePreRequisites as a warn-only pipeline adapter for the plan
// promotion flow. Extracted from qaPlanValidators.mjs (Batch 3B).

import { detectScenarioTableColumnMismatch } from './journeySync.mjs';
import { validatePreRequisites } from '../qaPlanGrammar/preRequisitesValidator.mjs';
import { getSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractScenarioRows, parseScenarioIdCell } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';

export function validateCoverageLedger(content, requiredCandidateIds = []) {
  const mappingSection = getSection(content, '## Scenario Mapping Table');
  const rows = extractScenarioRows(mappingSection);
  const foundIds = new Set(rows.flatMap((cells) => parseScenarioIdCell(cells[0])));
  const missingCandidates = requiredCandidateIds.filter((id) => !foundIds.has(id));
  const failures = [];
  const explicitNone = /\bnone\b/i.test(mappingSection);

  // Detect column-count mismatch — pipe rows exist but none parsed as valid 5-column rows.
  if (detectScenarioTableColumnMismatch(mappingSection, rows)) {
    failures.push(
      '## Scenario Mapping Table rows found but no row has the required 5 cells. ' +
      'Ensure the table uses the 5-column header: ' +
      '`scenario id | mapped candidate | mapped capability | recommended section | priority`'
    );
  }

  if (rows.length === 0 && requiredCandidateIds.length > 0) {
    failures.push('## Scenario Mapping Table must contain at least one scenario row.');
  }
  if (rows.length === 0 && requiredCandidateIds.length === 0 && !explicitNone) {
    failures.push('## Scenario Mapping Table must contain scenario rows or an explicit none marker when no candidate ids are required.');
  }
  if (missingCandidates.length > 0) {
    failures.push(`Missing scenario mappings for candidate ids: ${missingCandidates.join(', ')}`);
  }

  return { ok: failures.length === 0, failures, warnings: [], missingCandidates };
}

/**
 * Warn-only pipeline adapter for validatePreRequisites.
 * Always returns ok:true so it never blocks plan promotion.
 */
export function validatePreRequisitesPlan(markdown) {
  const { warnings } = validatePreRequisites(markdown)
  return { ok: true, failures: [], warnings }
}
