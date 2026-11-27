// Defect verify metrics (METRICS-CATALOG §3, SPEC-verify-labels), each unit with the reason it is in
// its group (SPEC-unit-details §2.1). Pure.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { byLane, unit } from './joins.mjs'
import { reasonFrom } from './unitReasons.mjs'

const VERIFY_WINDOW_DAYS = 30
const LABEL_NAMES = Object.freeze({ pass: 'ai-verify-pass', block: 'ai-verify-blocked', fail: 'ai-verify-failed' })
const ageDays = (date, asOf) => Math.round((Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000)
const day = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null)

// "ai-verify-pass on 2026-11-12", saying when the date is the resolution date stand-in.
const labelText = (f) => {
  const name = f.labelName ?? LABEL_NAMES[f.label] ?? 'verify label'
  const when = day(f.labelAt) ? ` on ${day(f.labelAt)}` : ' (no date)'
  const basis = f.labelDateBasis === 'resolutiondate' ? ' (resolution date; no label date in the changelog)' : ''
  return `${name}${when}${basis}`
}
const eligibleText = (f) => ((f.featureKeys ?? []).length
  ? `resolved Done on a feature you QA-own (${f.featureKeys.join(', ')})`
  : 'resolved Done, you are its QA owner')

const REASONS = Object.freeze({
  'handed-off': (f) => `${labelText(f)}: the AI handed it to a person`,
  'decided-pass': (f) => `${labelText(f)}: decided by the AI (pass)`,
  'decided-fail': (f) => `${labelText(f)}: decided by the AI (still reproduces)`,
  'pass-held': (f) => `${labelText(f)} · not reopened in ${VERIFY_WINDOW_DAYS} days`,
  'pass-reopened': (f) => `${labelText(f)} · reopened within ${VERIFY_WINDOW_DAYS} days`,
  'pass-window-open': (f, days) => `${labelText(f)} · ${VERIFY_WINDOW_DAYS}-day window still open (${days} days so far)`,
  'eligible-verified': (f) => `${eligibleText(f)} · ${labelText(f)}`,
  'eligible-unverified': (f) => `${eligibleText(f)} · no AI verify label`,
})
const DECISION_CODE = Object.freeze({ block: 'handed-off', pass: 'decided-pass', fail: 'decided-fail' })
const why = (r, code, ...args) => reasonFrom(REASONS, code, r.facts, ...args)

const metric = (id, toUnits) => (rows, ctx) => buildResult(catalogEntry(id), toUnits(byLane(rows, 'verify'), ctx), ctx)
const labelled = (rows) => rows.filter((r) => r.facts.label)
// The verify's own verdict in words (the evidence panel shows it too); null without a label.
export const decisionReason = (r) => (r.facts.label ? why(r, DECISION_CODE[r.facts.label] ?? 'decided-pass') : null)
const decisionUnit = (r, hit) => unit(r, hit, undefined, decisionReason(r))

const precisionUnit = (r, asOf) => {
  const days = ageDays(r.date, asOf)
  if (days < VERIFY_WINDOW_DAYS) return unit(r, null, undefined, why(r, 'pass-window-open', days))
  return r.facts.reopened ? unit(r, false, undefined, why(r, 'pass-reopened')) : unit(r, true, undefined, why(r, 'pass-held'))
}

const coverageUnit = (r) => (r.facts.label
  ? unit(r, true, undefined, why(r, 'eligible-verified'))
  : unit(r, false, undefined, why(r, 'eligible-unverified')))

export const VERIFY_METRICS = Object.freeze({
  // A verdict is a pass or a fail; a block fell back to a person (SPEC-verify-labels).
  'verify.decided': metric('verify.decided', (rows) => labelled(rows).map((r) => decisionUnit(r, r.facts.label !== 'block'))),
  // The owner's word for the complement of verify.decided (SPEC-by-function §2).
  'verify.fallback': metric('verify.fallback', (rows) => labelled(rows).map((r) => decisionUnit(r, r.facts.label === 'block'))),
  'verify.precision': metric('verify.precision', (rows, ctx) => rows.filter((r) => r.facts.label === 'pass').map((r) => precisionUnit(r, ctx.asOf))),
  'verify.coverage': metric('verify.coverage', (rows) => rows.filter((r) => r.facts.eligible).map(coverageUnit)),
})
