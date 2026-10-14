// Pure helpers for optional sections in the final-report prompt.

export function formatCoverageStatusSection(coverageStatus) {
  if (!coverageStatus) return ''
  const { status, counts: c, review_waived } = coverageStatus
  const waiverNote = review_waived
    ? '\n> **Review waiver in effect** — a qualitative review finding was waived (proceed-at-risk, never a deterministic coverage violation). See `review_waiver.json`.'
    : ''
  return `

## Coverage Status

**Overall:** ${status}${waiverNote}

- Source scenarios: ${c.source_scenarios}
- Browser execution units: ${c.browser_units}  ·  Unsupported (non-browser) units: ${c.unsupported_units}
- Master checks: ${c.master_pass}/${c.master_checks} pass
- Parity canaries: ${c.parity_canaries_pass}/${c.parity_canaries} pass
- Conditional/activated diagnostics: ${c.conditional_activated_pass}/${c.conditional_activated} pass (of ${c.conditional_total} predeclared)
- Setup steps: ${c.setup_steps_done ?? 0}/${c.setup_steps_total ?? 0}

Render \`pass_with_parity\` and \`partial\` distinctly from a bare \`pass\` wherever status appears in this report — never collapse them to the same label.
`
}

export function formatGateWaiverSection(gateWaivers) {
  const applied = gateWaivers ?? []
  if (applied.length === 0) return ''
  const rows = applied
    .map((waiver) => `- \`${waiver.gate}\` — ${waiver.reason} (approved by ${waiver.approved_by}${waiver.waived_at ? ` on ${waiver.waived_at}` : ''})`)
    .join('\n')
  return [
    '',
    '### Waived Gates',
    'This run did NOT satisfy the following run-accounting gates; it completed under an',
    'explicit, recorded waiver. State this plainly — do not present a waived gate as passed.',
    rows,
    '',
  ].join('\n')
}

export function formatKnowledgeSaveSection(reason) {
  if (!reason) return ''
  return [
    '',
    '### Knowledge Capture — NOT SAVED',
    `This run did not persist its knowledge: ${reason}`,
    'Findings recorded during execution may be lost. Say so plainly; do not present this run',
    'as having contributed knowledge.',
    '',
  ].join('\n')
}

export function formatCaptureFailureLines(count) {
  const normalized = Number.isInteger(count) && count >= 0 ? count : 0
  return [
    `- Capture failures (instrumentation only): ${normalized}`,
    '- Capture failures are evidence-collection problems; they never change scenario status.',
    '',
  ].join('\n')
}

function formatScopeSegmentsLine(scope) {
  const segments = scope.segments
  if (!Array.isArray(segments) || segments.length <= 1) return []
  const latest = segments[segments.length - 1]
  const added = Array.isArray(latest?.added_ids) ? latest.added_ids.length : 0
  return [`- Scope segments: ${segments.length} (latest added ${added} units on ${latest.created_at}); every segment is listed in execution_scope.json`]
}

export function formatExecutionScopeSection(scope) {
  if (!scope) return ''
  return [
    '',
    '### Execution Scope',
    `- Selector: \`${scope.expression ?? 'all'}\``,
    `- Selected execution units: ${(scope.selected_ids ?? []).length}`,
    `- Out of scope: ${(scope.excluded_ids ?? []).length}`,
    '- Preserve `out_of_scope` as a distinct non-failure outcome; never classify excluded cases as blocked.',
    '- Cite `execution_scope.json` as the authoritative frozen scope.',
    ...formatScopeSegmentsLine(scope),
    '',
  ].join('\n')
}
