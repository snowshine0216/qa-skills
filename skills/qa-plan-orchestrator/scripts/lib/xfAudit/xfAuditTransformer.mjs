// Pure module: post-subagent transformer for QPO Phase 4.5.
// Validates the xf_audit.json shape, merges scenarios into canonical layer
// sections, appends cross-cut bullets, renders the audit table, computes
// verdict drift. No fs, no LLM. Helpers are individually unit-testable.
//
// mergeInjections extracted to mergeXfInjections.mjs (file-size gate: 200 LOC)
// renderAuditTable extracted to renderXfAuditTable.mjs (file-size gate: 200 LOC)

import { CANONICAL_TOP_LAYERS } from '../layeringContracts/canonicalLayeringConstants.mjs'
import { mergeInjections } from './mergeXfInjections.mjs'
import { escapeRegex } from '../qaPlanGrammar/regexEscape.mjs'
import { renderAuditTable } from './renderXfAuditTable.mjs'

// Re-export for backwards compat (tests import from this module).
export { mergeInjections, renderAuditTable }

const VERDICT_ENUM = new Set(['APPLIED', 'ALREADY_COVERED', 'SKIPPED', 'OVERRIDDEN_BY_REVIEW'])
const TARGET_CATEGORY_ENUM = new Set([...CANONICAL_TOP_LAYERS, 'cross-cut AC'])
const SKIPPED_REASON_PREFIXES = [
  'skip_if matched:',
  'out-of-scope per draft',
  'keyword threshold met but applies_when did not:',
  'placeholder ',
  'target section absent from draft:',
]
const XF_TAG_RE = /^\[XF-(xf_[a-z0-9_]+)\]/
const PATTERN_ID_RE = /^xf_[a-z0-9_]+$/

/**
 * AC-TRANSFORM-2..6: Validate the auditor's xf_audit.json against the reservoir.
 *
 * @param {object} auditJson
 * @param {object[]} reservoir
 * @returns {{ok: true} | {ok: false, errors: string[]}}
 */
export function validateAuditShape(auditJson, reservoir) {
  const errors = []
  if (!auditJson || typeof auditJson !== 'object') {
    return { ok: false, errors: ['audit is not an object'] }
  }
  if (auditJson.schema_version !== 1) errors.push(`schema_version must be 1, got ${auditJson.schema_version}`)
  if (typeof auditJson.feature_key !== 'string' || auditJson.feature_key.length === 0) errors.push('feature_key must be a non-empty string')
  if (auditJson.reservoir_size !== reservoir.length) errors.push(`reservoir_size mismatch: expected ${reservoir.length}, got ${auditJson.reservoir_size}`)
  if (!Array.isArray(auditJson.verdicts)) errors.push('verdicts is not an array')
  else if (auditJson.verdicts.length !== reservoir.length) errors.push(`verdicts length mismatch: expected ${reservoir.length}, got ${auditJson.verdicts.length}`)
  else {
    const seenPatternIds = new Set()
    for (let i = 0; i < auditJson.verdicts.length; i++) {
      const v = auditJson.verdicts[i]
      const r = reservoir[i]
      if (v.pattern_id !== r.pattern_id) errors.push(`verdict[${i}] pattern_id mismatch: expected ${r.pattern_id}, got ${v.pattern_id}`)
      if (seenPatternIds.has(v.pattern_id)) errors.push(`duplicate pattern_id: ${v.pattern_id}`)
      seenPatternIds.add(v.pattern_id)
      if (!VERDICT_ENUM.has(v.verdict)) errors.push(`verdict[${i}].verdict invalid: ${v.verdict}`)
      if (!TARGET_CATEGORY_ENUM.has(v.target_category)) errors.push(`verdict[${i}].target_category invalid: ${v.target_category}`)
      if (v.verdict === 'SKIPPED') {
        const reasonOk = SKIPPED_REASON_PREFIXES.some(p => typeof v.reason === 'string' && v.reason.startsWith(p))
        if (!reasonOk) errors.push(`verdict[${i}].reason must start with one of the 5 prefixes, got: ${v.reason}`)
      }
      if (v.operation_class !== undefined && !Array.isArray(v.operation_class)) {
        errors.push(`verdict[${i}].operation_class must be an array of strings when present, got: ${typeof v.operation_class}`)
      } else if (Array.isArray(v.operation_class) && v.operation_class.some(x => typeof x !== 'string')) {
        errors.push(`verdict[${i}].operation_class items must all be strings`)
      }
      const scenarios = Array.isArray(v.scenarios) ? v.scenarios : []
      for (const s of scenarios) {
        const title = String(s.title || '')
        if (!title.startsWith('[XF-')) continue
        const m = XF_TAG_RE.exec(title)
        if (!m) errors.push(`verdict[${i}] scenario title has malformed XF tag: ${title}`)
        else if (!PATTERN_ID_RE.test(m[1])) errors.push(`verdict[${i}] XF tag slug not snake_case: ${m[1]}`)
      }
    }
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors }
}

/**
 * AC-TRANSFORM-8: Append anchored XF-applies bullets after matching scenario titles
 * for APPLIED cross-cut AC verdicts.
 *
 * @param {string} draftMarkdown
 * @param {object[]} verdicts
 * @returns {string}
 */
export function appendCrossCutBullets(draftMarkdown, verdicts) {
  let result = draftMarkdown
  for (const v of verdicts) {
    if (v.verdict !== 'APPLIED' || v.target_category !== 'cross-cut AC') continue
    const attachments = Array.isArray(v.cross_cut_attachments) ? v.cross_cut_attachments : []
    for (const att of attachments) {
      const pat = String(att.scenario_match_pattern || '')
      if (!pat) continue
      // Anchor a single bullet immediately after the matching scenario title line.
      const re = new RegExp(`(^[\\s]*\\* (?:P[123]\\s+)?[^\\n]*${escapeRegex(pat)}[^\\n]*$)`, 'm')
      const m = re.exec(result)
      if (!m) continue
      const indent = (m[0].match(/^[\s]*/) || [''])[0]
      // Indent the bullet one level deeper (4 spaces deeper conventionally).
      const childIndent = `${indent}    `
      const bullet = `${childIndent}* [XF-${v.pattern_id} applies](#${att.anchor_target})`
      const insertAt = m.index + m[0].length
      result = `${result.slice(0, insertAt)}\n${bullet}${result.slice(insertAt)}`
    }
  }
  return result
}

/**
 * AC-DRIFT-1: count verdict flips between prior and current audit.
 */
export function countVerdictDrift(currentAuditJson, priorAuditJson) {
  if (!priorAuditJson) return 0
  const cur = currentAuditJson?.verdicts || []
  const prev = priorAuditJson?.verdicts || []
  if (cur.length !== prev.length) return Math.abs(cur.length - prev.length)
  const prevById = new Map(prev.map(v => [v.pattern_id, v.verdict]))
  let flips = 0
  for (const v of cur) {
    if (prevById.has(v.pattern_id) && prevById.get(v.pattern_id) !== v.verdict) flips++
  }
  return flips
}

/**
 * AC-TEL-1, AC-TEL-3: derive xf_audit_summary from the audit JSON.
 */
export function summarizeAudit(auditJson, options = {}) {
  const verdicts = auditJson?.verdicts || []
  const applied = verdicts.filter(v => v.verdict === 'APPLIED')
  return {
    schema_version: 1,
    reservoir_size: auditJson?.reservoir_size || 0,
    applied: applied.length,
    already_covered: verdicts.filter(v => v.verdict === 'ALREADY_COVERED').length,
    skipped: verdicts.filter(v => v.verdict === 'SKIPPED').length,
    overridden_by_review: Number(options.overriddenByReview || 0), // item 005 AC-SUMMARY-1
    scenarios_injected: applied.reduce((n, v) => n + (Array.isArray(v.scenarios) ? v.scenarios.length : 0), 0),
    cross_cut_bullets_attached: applied
      .filter(v => v.target_category === 'cross-cut AC')
      .reduce((n, v) => n + (Array.isArray(v.cross_cut_attachments) ? v.cross_cut_attachments.length : 0), 0),
    wall_clock_ms: Number(options.wallClockMs || 0),
    verdict_drift_count: Number(options.driftCount || 0),
  }
}

/**
 * AC-TRANSFORM-1, AC-TRANSFORM-13: the pure planner. Composes validateAuditShape,
 * mergeInjections, appendCrossCutBullets, renderAuditTable, countVerdictDrift,
 * summarizeAudit. Returns writes and draft-appends; the fs caller executes.
 *
 * Idempotent: detects existing ## Cross-Functional Coverage Audit section and
 * replaces (not appends) when called on a draft that already has one.
 */
export function applyXfAudit({ auditJson, reservoir, draftMarkdown, priorAuditJson, now }) {
  const validation = validateAuditShape(auditJson, reservoir)
  if (!validation.ok) return { writes: [], appendsToDraft: [], summary: null, errors: validation.errors }
  // Idempotency: if the audit section already exists, skip scenario/cross-cut injection
  // (they were already injected in the prior run) and only replace the audit table.
  const alreadyHasAudit = /^## Cross-Functional Coverage Audit/m.test(draftMarkdown)
  const scenariosByCategory = alreadyHasAudit ? {} : groupScenariosByCategory(auditJson.verdicts)
  const withScenarios = alreadyHasAudit ? draftMarkdown : mergeInjections(draftMarkdown, scenariosByCategory)
  const withCrossCut = alreadyHasAudit ? withScenarios : appendCrossCutBullets(withScenarios, auditJson.verdicts)
  const drift = countVerdictDrift(auditJson, priorAuditJson)
  const table = renderAuditTable(auditJson.verdicts, reservoir, { drift })
  const finalDraft = insertOrReplaceAuditSection(withCrossCut, table)
  const summary = summarizeAudit(auditJson, { wallClockMs: 0, driftCount: drift })
  return { writes: [], appendsToDraft: [{ section: 'Cross-Functional Coverage Audit', content: finalDraft }], summary, errors: [] }
}

function groupScenariosByCategory(verdicts) {
  const grouped = {}
  for (const v of verdicts) {
    if (v.verdict !== 'APPLIED') continue
    if (v.target_category === 'cross-cut AC') continue
    const list = grouped[v.target_category] || (grouped[v.target_category] = [])
    for (const s of (v.scenarios || [])) list.push(s)
  }
  return grouped
}

function insertOrReplaceAuditSection(draft, tableMarkdown) {
  const existingRe = /\n## Cross-Functional Coverage Audit[\s\S]*?(?=\n## |$)/
  const journeyIdx = draft.search(/^## Journey Synthesis Table/m)
  if (existingRe.test(draft)) {
    return draft.replace(existingRe, `\n${tableMarkdown.trimEnd()}\n`)
  }
  const prefix = journeyIdx === -1 ? draft.trimEnd() + '\n\n' : draft.slice(0, journeyIdx)
  const suffix = journeyIdx === -1 ? '' : draft.slice(journeyIdx)
  return `${prefix}${tableMarkdown.trimEnd()}\n\n${suffix}`
}
