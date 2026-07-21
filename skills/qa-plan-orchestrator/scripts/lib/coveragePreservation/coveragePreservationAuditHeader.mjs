// Coverage-preservation contract: validates the column-header shape of the
// `## Coverage Preservation Audit` table before any row is parsed positionally
// (see coveragePreservationContract.mjs, which parses by column index). Split
// out of that module (Batch 3B) purely to keep both files under the 200-line
// module cap.

import { getSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';

/**
 * Pure: scan the `## Coverage Preservation Audit` section header for column shape.
 * Returns a list of failure strings (empty when the header is absent or matches the
 * expected shape — i.e. each canonical column appears at its expected index, with
 * synonyms accepted).
 *
 * The validator parses the audit by column position (see `parseCoveragePreservationRows`);
 * when the column order is wrong, downstream errors like "invalid disposition" surface
 * with no actionable hint. This header check fires a clear up-front diagnostic.
 *
 * Synonyms (case-insensitive, underscore/space/hyphen tolerant) are accepted so
 * older reviews that used shorthand column names still pass.
 *
 * Two distinct failure modes:
 *   1. The first pipe row has NO recognizable column name (likely a missing/header-less
 *      table). Emits a single "missing or unrecognized" failure and returns immediately.
 *   2. The header is recognizable but one or more canonical columns appear at the wrong
 *      index. Emits a per-column failure for each out-of-position column, since the
 *      column-position-aware downstream parser will read by index and produce misleading
 *      errors otherwise.
 */
const COVERAGE_AUDIT_HEADER_SYNONYMS = [
  ['rendered_plan_path', 'rendered_path', 'scenario', 'scenario_path', 'plan_path', 'path'],
  ['prior_round_status', 'prior_status', 'previous_status', 'before_status'],
  ['current_round_status', 'current_status', 'after_status', 'now_status', 'status'],
  ['evidence_source', 'evidence', 'source', 'source_evidence', 'citation'],
  ['disposition', 'verdict', 'action'],
  ['reason', 'reasoning', 'rationale', 'notes', 'comment'],
];

function normalizeAuditHeaderCell(cell) {
  return String(cell || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function findAuditHeaderColumn(normalized, expectedSynonyms) {
  for (let index = 0; index < normalized.length; index += 1) {
    if (expectedSynonyms.includes(normalized[index])) return index;
  }
  return -1;
}

export function validateCoveragePreservationAuditHeader(reviewNotesContent) {
  const failures = [];
  const section = getSection(reviewNotesContent, '## Coverage Preservation Audit');
  if (!section) return failures; // Section is optional in some contexts.
  for (const rawLine of section.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.every((c) => /^[-:]+$/.test(c))) continue; // separator row
    const normalized = cells.map(normalizeAuditHeaderCell);
    // Confirm at least one of the canonical synonyms is recognizable; if none,
    // the row is probably a data row and there is no header at all.
    const anyRecognizable = COVERAGE_AUDIT_HEADER_SYNONYMS.some(
      (synonyms) => findAuditHeaderColumn(normalized, synonyms) !== -1,
    );
    if (!anyRecognizable) {
      failures.push(
        `Coverage Preservation Audit column header missing or unrecognized: expected \`| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |\` (or recognizable synonyms — see references/review-rubric-phase5a.md). First pipe row: \`| ${cells.join(' | ')} |\`.`,
      );
      return failures;
    }
    // For each canonical column, the column-position-aware validator will read by index.
    // Emit a per-column failure when the column at that index doesn't match a synonym —
    // out-of-position columns must be flagged because positional parsing depends on order.
    for (let index = 0; index < COVERAGE_AUDIT_HEADER_SYNONYMS.length && index < normalized.length; index += 1) {
      const synonyms = COVERAGE_AUDIT_HEADER_SYNONYMS[index];
      if (!synonyms.includes(normalized[index])) {
        failures.push(
          `Coverage Preservation Audit column ${index + 1} should be \`${synonyms[0]}\` (or a synonym: ${synonyms.slice(1).join(', ') || '—'}), got \`${normalized[index] || '(empty)'}\`. The downstream validator parses by column position (see references/review-rubric-phase5a.md for the worked example).`,
        );
      }
    }
    return failures; // First pipe row IS the header; stop after checking it.
  }
  return failures;
}
