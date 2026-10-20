const evidenceStatus = (c) => c.credit_status && c.credit_status !== c.status ? `${c.status} (historical; current credit: ${c.credit_status}, presentation: ${c.presentation_compatibility})` : c.status
// skills/qa-browser-test/scripts/lib/run-reporting/coverageEvidence.mjs
// PURE: the report's RUN-WIDE evidence roll-up, by (dimension, value) and by
// (action, expected).
//
// Split out of verificationEvidence.mjs, which crossed the 200-line module ratchet.
// That file's header used to argue the two belonged together — "both answer what
// evidence does this run actually have, and a reader comparing them should not have to
// switch files" — and the seam was chosen because the argument is weakest here: the
// two blocks answer DIFFERENT questions (how was THIS scenario checked, vs which
// coverage coordinates have any evidence at all), render into DIFFERENT report
// sections, and share not one helper between them. Nothing was rewritten; the rows are
// byte-identical to what verificationEvidence emitted.

// Pure: one evidence row for an ITERATION check_result (dimension, value).
function formatDimensionEvidenceRow(c) {
  return `- ${c.description ?? `(${c.dimension}, ${c.value})`} — unit \`${c.unit_id ?? ''}\` — **${evidenceStatus(c)}** — evidence: ${c.evidence ? JSON.stringify(c.evidence) : '(none)'}`
}

// Pure: one evidence row for an ACCEPTANCE check_result (action/expected, no dimension/
// value) — fix A3 part 3, Task 8.
function formatAcceptanceEvidenceRow(c) {
  return `- ${c.description ?? `${c.action} → ${c.expected}`} — unit \`${c.unit_id ?? ''}\` — **${evidenceStatus(c)}** — evidence: ${c.evidence ? JSON.stringify(c.evidence) : '(none)'}`
}

// Pure: coverage-contract v2 (Task 8) — one evidence pointer per check, sorted within
// its own kind for a stable diff. `checkResults` is the run's flattened check_results[]
// (checkResult.mjs's deriveCheckResults). Distinguish what to render/drop by
// `check_kind`, never by null-ness: an ACCEPTANCE check_result (dimension/value are
// null, action/expected are the oracle) renders as its own `action → expected` row;
// the pre-existing null-dimension parity-canary ITERATION check (dimension/value both
// null — buildSecondaryCandidates' member fallback for a zero-iteration scenario) has
// no (dimension, value) coordinate worth rendering and stays dropped, exactly as
// before this task; every other ITERATION check_result renders its (dimension, value)
// row unchanged.
export function formatCoverageEvidenceSection(checkResults) {
  const all = checkResults || []
  const acceptanceRows = all.filter((c) => c.check_kind === 'acceptance')
  const dimensionRows = all.filter((c) => c.check_kind !== 'acceptance' && (c.description || c.dimension != null && c.value != null))
  if (acceptanceRows.length === 0 && dimensionRows.length === 0) return ''

  const sortedDimension = [...dimensionRows].sort((a, b) =>
    String(a.dimension).localeCompare(String(b.dimension)) || String(a.value).localeCompare(String(b.value)))
  const sortedAcceptance = [...acceptanceRows].sort((a, b) =>
    String(a.action).localeCompare(String(b.action)) || String(a.expected).localeCompare(String(b.expected)))

  const rows = [...sortedDimension.map(formatDimensionEvidenceRow), ...sortedAcceptance.map(formatAcceptanceEvidenceRow)].join('\n')
  return `

## Coverage Evidence by (dimension, value)

${rows}
`
}
