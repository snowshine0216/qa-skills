// Final-plan-promotion contract: validates the ## Section Review Checklist
// (one checkpoint row per canonical top-layer, a required action on any
// failed checkpoint) and that every ## Blocking Findings row is paired with a
// matching ## Rewrite Requests row. Extracted from qaPlanValidators.mjs
// (Batch 3B) — the blocking-findings/rewrite-requests pairing logic is split
// into validateBlockingFindingsRewritePairing to keep the main function under
// the 50-line limit.

import { normalizeContent } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractRowsForSection } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';
import { CANONICAL_TOP_LAYERS } from '../layeringContracts/canonicalLayeringConstants.mjs';

export const SECTION_CHECKLIST_STATUSES = Object.freeze(['pass', 'fail', 'n/a']);

function validateBlockingFindingsRewritePairing(content) {
  const failures = [];
  const blockingRows = extractRowsForSection(content, '## Blocking Findings', 5).map((cells) => ({
    findingId: cells[0],
    section: cells[1],
    issue: cells[2],
    whyBlocking: cells[3],
    requiredAction: cells[4],
  }));
  // Rewrite requests have two accepted shapes: the recommended `| finding_id | rewrite_summary |`
  // (2 cells) and the legacy `| step | section | scenario | required_action | notes |` form
  // (5+ cells). A mixed table — or rows with 3-4 cells — is ambiguous and is rejected with
  // a clear error so the malformed table can't silently pass BF↔rewrite pairing.
  const allRewriteRows = extractRowsForSection(content, '## Rewrite Requests', 2);
  const widths = new Set(allRewriteRows.map((cells) => (cells.length >= 5 ? '5+' : String(cells.length))));
  const allTwoCol = widths.size === 1 && widths.has('2');
  const allWideCol = widths.size === 1 && widths.has('5+');
  if (allRewriteRows.length > 0 && !allTwoCol && !allWideCol) {
    failures.push(
      'Rewrite Requests table has inconsistent column widths. Use either the 2-column form `| finding_id | rewrite_summary |` or the legacy 5+-column form `| step | section | scenario | required_action | notes |` — do not mix shapes.',
    );
  }
  const rewriteRows = allRewriteRows;
  for (const finding of blockingRows.filter((row) => row.findingId && row.findingId.toLowerCase() !== 'none')) {
    // Path 1 (recommended): row-id pairing — any rewrite-request row whose first cell equals the BF-N id.
    const findingIdLower = String(finding.findingId || '').toLowerCase().trim();
    const hasIdMatch = rewriteRows.some((cells) =>
      String(cells[0] || '').toLowerCase().trim() === findingIdLower,
    );
    if (hasIdMatch) continue;
    // Path 2 (legacy): required-action substring pairing.
    const requiredActionLower = String(finding.requiredAction || '').toLowerCase();
    if (
      requiredActionLower &&
      rewriteRows.some((cells) =>
        normalizeContent(cells.join(' ')).toLowerCase().includes(requiredActionLower),
      )
    ) {
      continue;
    }
    failures.push(`Blocking finding ${finding.findingId} must have a matching rewrite request (either same BF-id as row's first cell, or the required-action text inside a rewrite-request row).`);
  }
  return failures;
}

export function validateSectionReviewChecklist(content) {
  const failures = [];
  const rows = extractRowsForSection(content, '## Section Review Checklist', 5).map((cells) => ({
    section: cells[0],
    checkpoint: cells[1],
    status: String(cells[2] || '').toLowerCase(),
    evidence: cells[3],
    requiredAction: cells[4],
  }));
  const sections = new Set(rows.map((row) => row.section));
  for (const section of CANONICAL_TOP_LAYERS) {
    if (!sections.has(section)) {
      failures.push(`Section Review Checklist is missing checkpoint coverage for ${section}`);
    }
  }
  for (const row of rows) {
    if (row.status === 'fail' && (!row.requiredAction || row.requiredAction === 'none')) {
      failures.push(`Failed section checkpoint for ${row.section} must include a required action.`);
    }
  }

  failures.push(...validateBlockingFindingsRewritePairing(content));

  return { ok: failures.length === 0, failures, warnings: [] };
}
