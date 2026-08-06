// Final-plan-promotion contract: validates the ## Acceptance Criteria
// Coverage Audit section — every AC row must have a valid disposition
// (mapped/unmapped/out_of_scope), and no AC id may remain unmapped, unless
// the auto-satisfied marker is present. Extracted from qaPlanValidators.mjs
// (Batch 3B) — the invalid-disposition computation is split into
// collectInvalidAcDispositionFailures to keep the main function under the
// 50-line limit.

import { getSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractTableRows } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';

export const AC_COVERAGE_DISPOSITIONS = Object.freeze(['mapped', 'unmapped', 'out_of_scope']);
const ALLOWED_DISPOSITIONS = new Set(AC_COVERAGE_DISPOSITIONS);

function collectInvalidAcDispositionFailures(rows) {
  const failures = [];
  const invalidDispositions = rows
    .filter((r) => !ALLOWED_DISPOSITIONS.has(r.disposition))
    .map((r) => ({ ac_id: r.ac_id, disposition: r.disposition }));
  if (invalidDispositions.length > 0) {
    const rendered = invalidDispositions
      .map((r) => `${r.ac_id}=${r.disposition === '' ? '<blank>' : r.disposition}`)
      .join(', ');
    failures.push(
      `Phase 5a AC coverage audit has rows with unknown disposition (allowed: mapped|unmapped|out_of_scope): ${rendered}`
    );
  }
  return { failures, invalidDispositions };
}

/**
 * Validates the ## Acceptance Criteria Coverage Audit section.
 * Returns ok=true when every AC row has a valid disposition in
 * {mapped, out_of_scope} OR the auto-satisfied marker is present.
 *
 * Fails on: missing section, no rows + no marker, any AC row with
 * disposition === 'unmapped', or any AC row with an unknown disposition
 * (typo, blank, anything not in {mapped, unmapped, out_of_scope}).
 *
 * @returns {{ok: boolean, failures: string[], unmappedAcIds: string[], invalidDispositions: Array<{ac_id: string, disposition: string}>, missingSection: boolean}}
 */
export function validateAcceptanceCriteriaCoverageAudit(reviewNotesContent) {
  const section = getSection(reviewNotesContent, '## Acceptance Criteria Coverage Audit');
  if (!section) {
    return {
      ok: false,
      failures: ['Phase 5a review notes missing required section "## Acceptance Criteria Coverage Audit"'],
      unmappedAcIds: [],
      invalidDispositions: [],
      missingSection: true,
    };
  }
  if (/_no acceptance criteria — gate auto-satisfied_/i.test(section)
      || /_no acceptance criteria found_/i.test(section)) {
    return { ok: true, failures: [], unmappedAcIds: [], invalidDispositions: [], missingSection: false };
  }
  const rows = extractTableRows(section, 4).map((cells) => ({
    ac_id: String(cells[0] || '').trim(),
    disposition: String(cells[2] || '').trim().toLowerCase(),
  })).filter((row) => /^AC\d+$/.test(row.ac_id));

  if (rows.length === 0) {
    return {
      ok: false,
      failures: ['Phase 5a "## Acceptance Criteria Coverage Audit" has no AC rows and no auto-satisfied marker'],
      unmappedAcIds: [],
      invalidDispositions: [],
      missingSection: false,
    };
  }
  const { failures, invalidDispositions } = collectInvalidAcDispositionFailures(rows);
  const unmappedAcIds = rows.filter((r) => r.disposition === 'unmapped').map((r) => r.ac_id);
  if (unmappedAcIds.length > 0) {
    failures.push(`Phase 5a AC coverage audit lists unmapped AC ids: ${unmappedAcIds.join(', ')}`);
  }
  return {
    ok: failures.length === 0,
    failures,
    unmappedAcIds,
    invalidDispositions,
    missingSection: false,
  };
}
