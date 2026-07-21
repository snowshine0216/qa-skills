// Extracted from xfAuditTransformer.mjs when it exceeded 200 LOC.
// Pure: renders the ## Cross-Functional Coverage Audit markdown section. No fs, no LLM.
// Item 005 (AC-REC-8): adds the ### Overridden by review section when N > 0.

/**
 * AC-TRANSFORM-9, AC-TRANSFORM-10, AC-TRANSFORM-12, AC-DRIFT-2, AC-REC-8:
 * Render the ## Cross-Functional Coverage Audit section.
 *
 * @param {object[]} verdicts
 * @param {object[]} reservoir
 * @param {{drift?: number}} options
 * @returns {string}
 */
export function renderAuditTable(verdicts, reservoir, options = {}) {
  if (!verdicts || verdicts.length === 0) {
    return '## Cross-Functional Coverage Audit\n\nPatterns evaluated: 0'
  }
  const drift = Number(options.drift || 0)
  const hasDraftStatus = (reservoir || []).some(r => r && r.status === 'draft')
  const draftCount = (reservoir || []).filter(r => r && r.status === 'draft').length

  const applied = verdicts.filter(v => v.verdict === 'APPLIED')
  const alreadyCovered = verdicts.filter(v => v.verdict === 'ALREADY_COVERED')
  const overridden = verdicts.filter(v => v.verdict === 'OVERRIDDEN_BY_REVIEW')
  const skipped = verdicts.filter(v => v.verdict === 'SKIPPED')

  const header = '## Cross-Functional Coverage Audit\n\n'
  const summaryLine = overridden.length > 0
    ? `The orchestrator evaluated ${reservoir.length} patterns from the cross-functional reservoir against this feature. ${applied.length} applied, ${alreadyCovered.length} already covered, ${overridden.length} overridden by review, ${skipped.length} skipped.\n\n`
    : `The orchestrator evaluated ${reservoir.length} patterns from the cross-functional reservoir against this feature. ${applied.length} applied, ${alreadyCovered.length} already covered, ${skipped.length} skipped.\n\n`
  const driftHint = drift > 0 ? `> **Hint for Phase 5a reviewer:** ${drift} verdict(s) flipped since the previous run; investigate before approving.\n\n` : ''
  const draftWarn = hasDraftStatus ? `> **NOTE (Stage A):** This audit included ${draftCount} draft-status articles. Promote them via human review before relying on the audit in production.\n\n` : ''

  const appliedTable = applied.length === 0 ? '' : `### Applied ([XF] tags injected)\n| Pattern | Reason it applies | Scenarios added | Target section |\n| --- | --- | --- | --- |\n${applied.map(v => `| <a id="xf-${v.pattern_id}"></a>[XF-${v.pattern_id}] | ${(v.reasoning || [])[0] || ''} | ${(v.scenarios || []).length} | ${v.target_category} |`).join('\n')}\n\n`

  const coveredTable = alreadyCovered.length === 0 ? '' : `### Already covered (audit-trail only)\n| Pattern | Where the draft already covered it |\n| --- | --- |\n${alreadyCovered.map(v => `| <a id="xf-${v.pattern_id}"></a>[XF-${v.pattern_id}] | ${v.already_covered_at || ''} |`).join('\n')}\n\n`

  const overriddenTable = overridden.length === 0 ? '' : `### Overridden by review (5b removed the injected scenarios)\n| Pattern | Original verdict | Reviewer note |\n| --- | --- | --- |\n${overridden.map(v => `| <a id="xf-${v.pattern_id}"></a>[XF-${v.pattern_id}] | APPLIED | ${v.reason || ''} |`).join('\n')}\n\n`

  const skippedTable = skipped.length === 0 ? '' : `### Skipped (with reason)\n| Pattern | Skip reason |\n| --- | --- |\n${skipped.map(v => `| <a id="xf-${v.pattern_id}"></a>[XF-${v.pattern_id}] | ${v.reason || ''} |`).join('\n')}\n`

  return `${header}${summaryLine}${draftWarn}${driftHint}${appliedTable}${coveredTable}${overriddenTable}${skippedTable}`
}
