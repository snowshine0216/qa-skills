// Final-plan-promotion contract: validates the `## Coverage Completeness
// Lens Audit` section in Phase 5a review notes. Every Phase 5a round MUST
// emit one row per lens id from COVERAGE_COMPLETENESS_LENSES, using the
// schema:
//
//   | lens_id | lens_name | applicable | evidence | gap_summary | status |
//
// Rules (feature-agnostic):
//   - All 9 lens rows must be present. No skipping silently.
//   - applicable ∈ {yes, no}.
//   - applicable=no requires evidence cell to explain why the lens does not
//     apply, and status MUST be n/a.
//   - applicable=yes requires evidence cell to cite a context artifact /
//     design section that established the lens applies.
//   - status ∈ {pass, fail, n/a}.
//   - status=fail requires a non-empty gap_summary listing the specific
//     missing scenarios — those scenarios MUST be added in the refactor
//     pass (or surfaced as Blocking Findings with matching Rewrite Requests).
//
// Task 2.5b / spec §3: once the priority budget is reached, the pairing
// requirement below (status=fail lenses MUST be paired with a `BF-LENS-<id>`
// Blocking Finding) is demoted to an advisory (non-blocking) warning — a
// lens gap past budget is advice, not a forced add-scenario finding. Pass
// `options.overBudget: true` (computed by the caller from `task.priority_budget`
// and the draft's scenario count via `isDraftOverPriorityBudget`) to enable
// the demotion. Every other rule (schema, evidence, gap_summary) stays
// blocking regardless of budget.
//
// Extracted from qaPlanValidators.mjs (Batch 3B) — the per-row validation and
// the blocking-findings pairing gate are split into helpers to keep the main
// function under the 50-line limit.

import { extractRowsForSection } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';
import {
  COVERAGE_COMPLETENESS_LENSES,
  COVERAGE_LENS_ALLOWED_APPLICABLE,
  COVERAGE_LENS_ALLOWED_STATUS,
  isEmptyCell,
} from './coverageCompletenessLenses.mjs';

function collectLensRowFailures(row, allowedIds) {
  const failures = [];
  if (!allowedIds.has(row.lensId)) {
    failures.push(
      `Coverage Completeness Lens Audit has unknown lens_id "${row.lensId}". Allowed lens ids: ${[...allowedIds].join(', ')}.`,
    );
    return failures;
  }
  if (!COVERAGE_LENS_ALLOWED_APPLICABLE.has(row.applicable)) {
    failures.push(
      `Coverage Completeness Lens Audit row for ${row.lensId} has invalid applicable value "${row.applicable}". Allowed: yes, no.`,
    );
  }
  if (!COVERAGE_LENS_ALLOWED_STATUS.has(row.status)) {
    failures.push(
      `Coverage Completeness Lens Audit row for ${row.lensId} has invalid status "${row.status}". Allowed: pass, fail, n/a.`,
    );
  }
  if (row.applicable === 'yes' && isEmptyCell(row.evidence)) {
    failures.push(
      `Coverage Completeness Lens Audit row for ${row.lensId} marked applicable=yes requires a non-empty evidence cell citing the design / coverage-ledger / context artifact section that established the lens applies.`,
    );
  }
  if (row.applicable === 'no' && isEmptyCell(row.evidence)) {
    failures.push(
      `Coverage Completeness Lens Audit row for ${row.lensId} marked applicable=no requires a non-empty evidence cell explaining why the lens does not apply to this feature.`,
    );
  }
  if (row.applicable === 'no' && row.status !== 'n/a' && COVERAGE_LENS_ALLOWED_STATUS.has(row.status)) {
    failures.push(
      `Coverage Completeness Lens Audit row for ${row.lensId} marked applicable=no must have status=n/a (got "${row.status}").`,
    );
  }
  if (row.status === 'fail' && isEmptyCell(row.gapSummary)) {
    failures.push(
      `Coverage Completeness Lens Audit row for ${row.lensId} has status=fail but empty gap_summary. List the specific missing scenarios so the refactor pass can add them.`,
    );
  }
  return failures;
}

// Pair every status=fail lens row with a BF-LENS-<lens_id> row in
// `## Blocking Findings` so the acceptance gate can block accept until
// the matching rewrite request lands. Without this, an agent could silently
// mark a lens fail with gap_summary filled in but never trigger the
// refactor pass — the gap would persist into the final draft.
function collectLensBlockingFindingFailures(rows, allowedIds, content, overBudget) {
  const failures = [];
  const warnings = [];
  const failingLensIds = rows
    .filter((row) => allowedIds.has(row.lensId) && row.status === 'fail')
    .map((row) => row.lensId);
  if (failingLensIds.length > 0) {
    const blockingFindingsRows = extractRowsForSection(content, '## Blocking Findings', 1);
    const blockingIds = new Set(
      blockingFindingsRows.map((cells) => String(cells[0] || '').trim().toUpperCase()),
    );
    for (const lensId of failingLensIds) {
      const expectedBfId = `BF-LENS-${lensId}`;
      if (!blockingIds.has(expectedBfId)) {
        const message = `Coverage Completeness Lens Audit row for ${lensId} has status=fail but no matching \`${expectedBfId}\` row in \`## Blocking Findings\`. Add the Blocking Finding + a matching Rewrite Request so the refactor pass adds the missing scenarios before \`accept\`.`;
        if (overBudget) {
          warnings.push(`${message} (advisory — priority budget reached, spec §3: lens gaps past budget are advice, not a forced add-scenario finding)`);
        } else {
          failures.push(message);
        }
      }
    }
  }
  return { failures, warnings };
}

/**
 * @param {string} content review_notes_<feature-id>.md content
 * @param {{overBudget?: boolean}} [options]
 * @returns {{ok: boolean, failures: string[], warnings: string[]}}
 */
export function validateCoverageCompletenessLensAudit(content, options = {}) {
  const { overBudget = false } = options;
  const failures = [];
  const warnings = [];
  const rows = extractRowsForSection(content, '## Coverage Completeness Lens Audit', 6).map(
    (cells) => ({
      lensId: String(cells[0] || '').trim().toUpperCase(),
      lensName: cells[1],
      applicable: String(cells[2] || '').trim().toLowerCase(),
      evidence: cells[3],
      gapSummary: cells[4],
      status: String(cells[5] || '').trim().toLowerCase(),
    }),
  );

  const allowedIds = new Set(COVERAGE_COMPLETENESS_LENSES.map((l) => l.id));
  const seenIds = new Set(rows.map((r) => r.lensId).filter((id) => allowedIds.has(id)));

  for (const lens of COVERAGE_COMPLETENESS_LENSES) {
    if (!seenIds.has(lens.id)) {
      failures.push(
        `Coverage Completeness Lens Audit is missing required row for lens ${lens.id} (${lens.name}). All 9 lenses must be assessed — see references/coverage-completeness-lenses.md.`,
      );
    }
  }

  for (const row of rows) {
    failures.push(...collectLensRowFailures(row, allowedIds));
  }

  const blockingResult = collectLensBlockingFindingFailures(rows, allowedIds, content, overBudget);
  failures.push(...blockingResult.failures);
  warnings.push(...blockingResult.warnings);

  return { ok: failures.length === 0, failures, warnings };
}
