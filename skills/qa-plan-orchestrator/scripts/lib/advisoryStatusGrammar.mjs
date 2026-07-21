// Final-plan-promotion contract: shared grammar for parsing/interpreting
// advisory-findings and bypass-review entries in review_notes/review_delta
// (## Advisory Findings Resolution, ## Advisory Checkpoint Resolution,
// ## Advisory Findings). Extracted from qaPlanValidators.mjs (Batch 3B).

import { getSection } from './qaPlanSectionGrammar.mjs';
import { extractTableRows } from './qaPlanTableGrammar.mjs';
import { normalizeStatusKeyword } from './qaPlanTextMatching.mjs';

// getAdvisorySection supports both the current heading and the old heading used in
// artifacts produced before this schema was introduced (backward compatibility).
export function getAdvisorySection(content) {
  return getSection(content, '## Advisory Findings Resolution') ||
         getSection(content, '## Non-Blocking Findings Resolution');
}

export function getAdvisoryCheckpointSection(content) {
  return getSection(content, '## Advisory Checkpoint Resolution');
}

// Parses AF-* finding IDs from the ## Advisory Findings section of review_notes.
// Returns an array of { findingId } objects. Used by validatePhase5aAcceptanceGate.
export function parseAdvisoryFindings(content) {
  const section = getSection(content, '## Advisory Findings');
  const ids = [];
  for (const line of section.split('\n')) {
    const match = line.match(/###?\s+(AF-\d+)/);
    if (match) ids.push({ findingId: match[1] });
  }
  return ids;
}

export const ADVISORY_TERMINAL = new Set(['resolved', 'acknowledged', 'accepted-risk', 'bypass-review']);


// Parses finding-ids that have a terminal status in the advisory section of review_delta.
// Returns a Set<string> of resolved finding IDs.
// For bypass-review, validates that reviewer ID and reason are present.
export function extractResolvedAdvisoryIds(advisorySection) {
  const resolved = new Set();
  const failures = [];

  for (const cells of extractTableRows(advisorySection, 3)) {
    const id = String(cells[0] || '').trim();

    // Look for bypass-review in any position
    const bypassIndex = cells.findIndex(cell => String(cell || '').toLowerCase().trim() === 'bypass-review');

    if (bypassIndex !== -1) {
      // Found bypass-review, check if we have reviewer and reason after it
      const remainingCells = cells.length - bypassIndex - 1;
      if (remainingCells >= 2) {
        const reviewerId = String(cells[bypassIndex + 1] || '').trim();
        const reason = String(cells[bypassIndex + 2] || '').trim();
        if (reviewerId && reason) {
          resolved.add(id);
        } else {
          failures.push(`bypass-review entries must include reviewer ID and reason: ${id}`);
        }
      } else {
        failures.push(`bypass-review entries must include reviewer ID and reason: ${id}`);
      }
    } else {
      // Standard format - status is the last cell (strip any " — reason: ..." suffix).
      const status = normalizeStatusKeyword(cells[cells.length - 1]);
      // bypass-review with inline reason suffix is malformed — the canonical format
      // requires reviewer ID and reason in separate cells, caught above. Reject here
      // so the normalizer can't smuggle a collapsed `bypass-review — reason: ...`
      // row past the reviewer/reason gate.
      if (status === 'bypass-review') {
        failures.push(`bypass-review entries must include reviewer ID and reason in separate cells: ${id}`);
        continue;
      }
      if (id && ADVISORY_TERMINAL.has(status)) {
        resolved.add(id);
      }
    }
  }

  return { resolved, failures };
}

/**
 * Extract bypass-review entries from advisory section for audit logging.
 * Returns array of { findingId, reviewerId, reason } objects.
 */
export function extractBypassEntries(advisorySection) {
  const entries = [];

  for (const cells of extractTableRows(advisorySection, 3)) {
    const id = String(cells[0] || '').trim();
    const fullEntry = cells.slice(2).join(' | ');

    if (fullEntry.toLowerCase().startsWith('bypass-review |')) {
      const parts = fullEntry.split(' | ');
      if (parts.length >= 3) {
        const reviewerId = parts[1]?.trim();
        const reason = parts.slice(2).join(' | ').trim();
        if (reviewerId && reason) {
          entries.push({ findingId: id, reviewerId, reason });
        }
      }
    }
  }

  return entries;
}

export const BLOCKING_TERMINAL = new Set(['resolved', 'blocked']);
