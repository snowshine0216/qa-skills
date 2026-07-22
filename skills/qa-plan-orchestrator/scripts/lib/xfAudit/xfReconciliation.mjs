// Pure planner for the Phase 5b reconciliation pass (AC-REC-*).
// See item 005 spec: docs/2026-05-21-xf-augmentation/items/005-spec.md
//
// Module surface (all pure, no fs, no env, no time read):
//   countInlineTags(mergedDraftMarkdown, patternIds) → Map<pattern_id, count>
//   parseRemovedInjectionsHints(checkpointDeltaMarkdown) → Array<{pattern_id, reason}>
//   reconcileXfAudit({ priorAuditJson, mergedDraftMarkdown, removedInjectionsHints, now })
//     → { reconciledAuditJson, overriddenPatterns, summaryDelta, errors }
//   composeFeedbackRows(overriddenPatterns) → string[]

const AUDIT_SECTION_HEADING = /^## Cross-Functional Coverage Audit\s*$/m

/**
 * AC-REC-2 + AC-REC-3: count `[XF-<pattern_id>]` occurrences in the merged draft body,
 * excluding the ## Cross-Functional Coverage Audit section (which contains audit-table
 * rows that would otherwise inflate the count).
 *
 * @param {string} mergedDraftMarkdown
 * @param {string[]} patternIds
 * @returns {Map<string, number>}
 */
export function countInlineTags(mergedDraftMarkdown, patternIds) {
  const md = String(mergedDraftMarkdown || '')
  const match = AUDIT_SECTION_HEADING.exec(md)
  const body = match ? md.slice(0, match.index) : md
  const out = new Map()
  for (const pid of patternIds) {
    const needle = `[XF-${pid}]`
    let count = 0
    let from = 0
    while (true) {
      const idx = body.indexOf(needle, from)
      if (idx === -1) break
      count++
      from = idx + needle.length
    }
    out.set(pid, count)
  }
  return out
}

const SECTION_HEADING_SPLIT = /^## Cross-Functional Coverage Audit\s*$/m

/**
 * AC-REC-1, AC-REC-4..6, AC-REC-10..11: pure planner. No fs, no env, no time read
 * (the `now` parameter is accepted for caller convention but not used in output JSON).
 *
 * @param {object} args
 * @param {object} args.priorAuditJson
 * @param {string} args.mergedDraftMarkdown
 * @param {Array<{pattern_id: string, reason: string|null}>} [args.removedInjectionsHints]
 * @param {Date} [args.now]
 * @returns {{
 *   reconciledAuditJson: object,
 *   overriddenPatterns: Array<{pattern_id: string, original_verdict: string, post_review_verdict: string, reviewer_note: string}>,
 *   summaryDelta: { overridden_by_review: number },
 *   errors: string[]
 * }}
 */
export function reconcileXfAudit({ priorAuditJson, mergedDraftMarkdown, removedInjectionsHints, now }) {
  const hints = Array.isArray(removedInjectionsHints) ? removedInjectionsHints : []
  if (!priorAuditJson || !Array.isArray(priorAuditJson.verdicts) || priorAuditJson.verdicts.length === 0) {
    // AC-REC-11: no-op on empty audit
    return {
      reconciledAuditJson: priorAuditJson || { schema_version: 1, verdicts: [] },
      overriddenPatterns: [],
      summaryDelta: { overridden_by_review: 0 },
      errors: [],
    }
  }

  // Split body vs. audit-section for both tag-count + scenario survival checks.
  const match = SECTION_HEADING_SPLIT.exec(mergedDraftMarkdown)
  const body = match ? mergedDraftMarkdown.slice(0, match.index) : mergedDraftMarkdown

  const reservoirPatternIds = priorAuditJson.verdicts.map(v => v.pattern_id)
  const tagCounts = countInlineTags(mergedDraftMarkdown, reservoirPatternIds)
  const hintByPid = new Map(hints.map(h => [h.pattern_id, h]))

  const overriddenPatterns = []
  const reconciledVerdicts = priorAuditJson.verdicts.map(v => reconcileOne(v, tagCounts.get(v.pattern_id) || 0, body, hintByPid, overriddenPatterns))

  return {
    reconciledAuditJson: { ...priorAuditJson, verdicts: reconciledVerdicts },
    overriddenPatterns,
    summaryDelta: { overridden_by_review: overriddenPatterns.length },
    errors: [],
  }
}

function reconcileOne(verdict, tagCount, body, hintByPid, overriddenAccumulator) {
  if (verdict.verdict !== 'APPLIED') {
    // ALREADY_COVERED, SKIPPED, OVERRIDDEN_BY_REVIEW → preserve verbatim (AC-REC-4 third bullet).
    return verdict
  }
  if (verdict.target_category === 'cross-cut AC') {
    // AC-REC-4 second bullet: cross-cut patterns do not flip on tag count.
    return verdict
  }
  if (tagCount === 0) {
    // Flip to OVERRIDDEN_BY_REVIEW (AC-REC-4 first bullet).
    const reviewerNote = resolveReviewerNote(hintByPid.get(verdict.pattern_id))
    const flipped = {
      ...verdict,
      verdict: 'OVERRIDDEN_BY_REVIEW',
      reason: reviewerNote,
      scenarios: [],
    }
    overriddenAccumulator.push({
      pattern_id: verdict.pattern_id,
      original_verdict: 'APPLIED',
      post_review_verdict: 'OVERRIDDEN_BY_REVIEW',
      reviewer_note: reviewerNote,
    })
    return flipped
  }
  // AC-REC-6: partial removal — rewrite scenarios array to only those whose title appears in body.
  const surviving = (verdict.scenarios || []).filter(s => body.includes(String(s.title || '')))
  if (surviving.length === (verdict.scenarios || []).length) return verdict
  return { ...verdict, scenarios: surviving }
}

function resolveReviewerNote(hint) {
  if (hint && typeof hint.reason === 'string' && hint.reason.trim().length > 0) {
    return hint.reason
  }
  return 'no reason given'
}

const HINT_HEADING_RE = /^#{2,3}\s+Removed XF Injections\s*$/m
const HINT_BULLET_RE = /^[-*]\s+\[XF-([a-z0-9_]+)\](?:\s*[—:\-]\s*(.+?))?\s*$/

/**
 * AC-REC-9: parse `## Removed XF Injections` (or `### …`) bullets out of the
 * Phase 5b checkpoint-delta markdown. Returns Array<{pattern_id, reason}>. The
 * caller (runPhase5bReconciliation.mjs) reads the file from disk; this helper
 * is pure (string in, array out).
 *
 * @param {string|null|undefined} checkpointDeltaMarkdown
 * @returns {Array<{pattern_id: string, reason: string|null}>}
 */
export function parseRemovedInjectionsHints(checkpointDeltaMarkdown) {
  const md = String(checkpointDeltaMarkdown || '')
  if (md.length === 0) return []
  const start = HINT_HEADING_RE.exec(md)
  if (!start) return []
  const startLevel = (start[0].match(/^#+/) || [''])[0].length
  const afterStart = md.slice(start.index + start[0].length)
  const stop = new RegExp(`^#{1,${startLevel}}\\s+\\S`, 'm').exec(afterStart)
  const section = stop ? afterStart.slice(0, stop.index) : afterStart
  const out = []
  for (const line of section.split('\n')) {
    const m = HINT_BULLET_RE.exec(line)
    if (!m) continue
    const reason = (m[2] && m[2].trim().length > 0) ? m[2].trim() : null
    out.push({ pattern_id: m[1], reason })
  }
  return out
}

/**
 * AC-FEEDBACK-2: serialize override rows in the exact key order the spec requires.
 * Pure: no fs. Caller does the append + dedup.
 *
 * @param {Array<{pattern_id: string, original_verdict: string, post_review_verdict: string, reviewer_note: string}>} overriddenPatterns
 * @returns {string[]}
 */
export function composeFeedbackRows(overriddenPatterns) {
  return (overriddenPatterns || []).map(o => JSON.stringify({
    pattern_id: o.pattern_id,
    original_verdict: o.original_verdict,
    post_review_verdict: o.post_review_verdict,
    reviewer_note: o.reviewer_note,
  }))
}
