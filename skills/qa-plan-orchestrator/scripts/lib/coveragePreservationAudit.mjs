// Pure: schema + lookups for the per-round coverage-preservation audit sidecar
// (spec §4 / CONTEXT.md term coverage_preservation_audit_r<N>.json — but see
// Task 3.3: the on-disk filename is phase-qualified,
// coverage_preservation_audit_<phaseId>_r<N>.json, since round counters are
// per-phase and the bare name collides across phases at the same round
// number). qa-refactor (phase5a/5b) or the phase6 draft agent emits one
// alongside each new draft round that removes a scenario; validators load
// it so audited disappearances pass and unaudited ones still fail as silent
// regressions. validateAuditSidecar additionally schema-validates the
// sidecar's shape (wired at phase5a/phase6 post-validation, runPhase.mjs) so
// a malformed entry cannot silently suppress a real regression the way a
// bare auditedRemovals() lookup (removed_title presence only) would.
export const AUDIT_DISPOSITIONS = ['merged-into', 'superseded-by', 'out-of-scope'];

export function validateAuditSidecar(sidecar) {
  const rows = (sidecar && Array.isArray(sidecar.removed)) ? sidecar.removed : [];
  const failures = rows.flatMap((row) => validateAuditRow(row));
  return { ok: failures.length === 0, failures };
}

function validateAuditRow(row) {
  if (!row || !row.removed_title) return ['audit entry missing removed_title'];

  const failures = [];
  if (!AUDIT_DISPOSITIONS.includes(row.disposition)) {
    failures.push(`unknown disposition: ${row.disposition}`);
  }
  if (!row.reason) {
    failures.push(`audit entry for "${row.removed_title}" missing reason`);
  }
  if (row.disposition === 'out-of-scope' && row.target_title !== null) {
    failures.push(`out-of-scope entry "${row.removed_title}" must have target_title null`);
  }
  if ((row.disposition === 'merged-into' || row.disposition === 'superseded-by') && !row.target_title) {
    failures.push(`${row.disposition} entry "${row.removed_title}" requires a target_title`);
  }
  return failures;
}

export function auditedRemovals(sidecar) {
  const rows = (sidecar && Array.isArray(sidecar.removed)) ? sidecar.removed : [];
  const wellFormedRows = rows.filter((row) => row && row.removed_title);
  return new Map(wellFormedRows.map((row) => [row.removed_title, row]));
}

// Task 3.4b: pure renderer for "phase 5b reconciliation surfaces the round's
// merges to the operator" (spec §4). Consumes a round's sidecar (any phase —
// callers pass the phase5a round that fed the current phase5b checkpoint)
// and renders a "## Merges this round" section, one line per well-formed
// removed row: "<removed_title> → <disposition> → <target_title>". Returns
// '' (no section) when there is nothing to report, so callers that only emit
// output when this is non-empty stay byte-identical to today by default.
export function formatMergesThisRoundSection(sidecar) {
  const rows = [...auditedRemovals(sidecar).values()];
  if (rows.length === 0) return '';
  return ['## Merges this round', '', ...rows.map(formatMergeLine)].join('\n');
}

function formatMergeLine(row) {
  const target = row.target_title || '(none)';
  return `- ${row.removed_title} → ${row.disposition} → ${target}`;
}
