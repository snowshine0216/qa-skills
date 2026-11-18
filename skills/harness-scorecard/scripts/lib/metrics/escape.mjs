// Escape metrics for New feature test (SPEC-stage-3 §2). Pure.
// Defect rows carry flat facts from settle (collector/settle/escapes.mjs); owner corrections
// override them on read: escapeState ('ai-found' | 'candidate' | 'confirmed' | 'rejected'),
// missedAt (the step), escapeCode. Read escape state through effectiveEscapeState, never
// facts.escapeState directly (SPEC-nft-authentic §4.6). A unit's date is the defect's created day.
import { catalogEntry } from './catalog.mjs'
import { buildResult, buildUnavailable } from './result.mjs'
import { genuineness } from './genuineness.mjs'
import { unit } from './joins.mjs'
import { weekStart } from './week.mjs'
import { CODE_RETIRED, NOT_CODED, codeBucket } from './codebook.mjs'
import { OUTSIDE, answerReason, lookup, quoted, reasonFrom, splitLeftOut, standing } from './unitReasons.mjs'

export const MISSED_STEPS = Object.freeze(['plan', 'run', 'misclassified', 'filing', 'out-of-reach'])
export const NOT_GIVEN = 'not-given'
export const ZERO_STEPS = Object.freeze(Object.fromEntries([...MISSED_STEPS, NOT_GIVEN].map((s) => [s, 0])))

// The escape population: defect rows settle marked. Settle sets escapeFeature with every escape
// state and corrections never set it, so a correction on a row settle no longer marks (resolved
// Duplicate, feature link removed) keeps its state but leaves every escape number, card and list.
export const inEscapePopulation = (row) => row.lane === 'defect' && Boolean(row.facts?.escapeFeature)

// The owner's free text behind an escape: the reason on the latest correction that set its state
// or the step it slipped through. A code answer (facts.escapeCode) never replaces it.
const REASON_FIELDS = Object.freeze(['facts.escapeState', 'facts.missedAt'])
export const escapeReason = (row) => answerReason(row, REASON_FIELDS)

// SPEC-nft-authentic §4.6: an AI claim label settle found in Jira (escapeSettledState 'ai-found',
// which no correction touches) beats an older 'rejected' answer. 'confirmed' is never overridden;
// the answer and its reason stay in row.corrections.
export const effectiveEscapeState = (row) => {
  const state = row.facts?.escapeState
  return state === 'rejected' && row.facts?.escapeSettledState === 'ai-found' ? 'ai-found' : state
}

export const escapeRows = (rows) => rows.filter((r) => inEscapePopulation(r) && effectiveEscapeState(r))
export const isConfirmed = (row) => effectiveEscapeState(row) === 'confirmed'

// A confirmed escape that is not real stays in the leaked count and the step split (it is still
// the owner's answer) but no recall counts it: the UI tags it "Won't Fix, not counted".
export const countedEscape = (row) => !(isConfirmed(row) && genuineness(row) === 'not-real')

// Why an escape is a hit, a miss, pending or left out (SPEC-data-accuracy §4.5): the one table of
// sentences for escape recall, which run recall extends. Each names the evidence.
const CLAIM_LABELS = Object.freeze(['ai-discovered', 'ai-filed'])
const claimLabel = (row) => (row.facts.labels ?? []).find((l) => CLAIM_LABELS.includes(l)) ?? 'AI claim'
const stepPhrase = (row) => (MISSED_STEPS.includes(row.facts.missedAt) ? `missed at ${row.facts.missedAt}` : 'no step given')
const UNKNOWN_IF_REAL = 'with a merged PR or verify label · real or not unknown'
export const ESCAPE_REASONS = Object.freeze({
  'ai-found-real': (r) => `${claimLabel(r)} label · real (${standing(r)})`,
  'ai-found-unconfirmed': (r) => `${claimLabel(r)} label · ${standing(r)} ${UNKNOWN_IF_REAL}`,
  'confirmed-at-plan': () => 'confirmed escape · missed at plan',
  'confirmed-at-run': () => 'confirmed escape · missed at run',
  'confirmed-misclassified': () => 'confirmed escape · the run saw it and called it not a product issue',
  'confirmed-at-filing': () => 'confirmed escape · missed at filing (the run reported it)',
  'confirmed-out-of-reach': () => "confirmed escape · out of the run's reach",
  // A miss for escape recall, so it never says "waiting"; run recall, where it is pending, overrides it.
  'confirmed-no-step': () => 'confirmed escape · no missed-at step given yet',
  'confirmed-unconfirmed': (r) => `confirmed escape · ${standing(r)} ${UNKNOWN_IF_REAL}`,
  'candidate-unanswered': () => 'escape candidate · not answered yet',
  'left-out-not-real': (r) => `${claimLabel(r)} label but ${standing(r)} · not counted`,
  'left-out-wont-fix': (r) => `confirmed escape, ${stepPhrase(r)}, but ${standing(r)} · not counted`,
  'left-out-archived': (r) => `confirmed escape, ${stepPhrase(r)}, but archived · not counted`,
  'left-out-rejected': (r) => `you answered: not an escape${quoted(escapeReason(r))}`,
})

// Codes both recalls share. A not-real escape is left out of every recall (§4.2).
const AI_FOUND_CODE = Object.freeze({ real: 'ai-found-real', unconfirmed: 'ai-found-unconfirmed', 'not-real': 'left-out-not-real' })
export const aiFoundCode = (row) => lookup(AI_FOUND_CODE, genuineness(row))
export const notRealCode = (row) => (row.facts.archived ? 'left-out-archived' : 'left-out-wont-fix')
const STEP_CODE = Object.freeze({
  plan: 'confirmed-at-plan', run: 'confirmed-at-run', misclassified: 'confirmed-misclassified',
  filing: 'confirmed-at-filing', 'out-of-reach': 'confirmed-out-of-reach', [NOT_GIVEN]: 'confirmed-no-step',
})
const escapeConfirmedCode = (row) => {
  const verdict = genuineness(row)
  if (verdict === 'not-real') return notRealCode(row)
  return verdict === 'unconfirmed' ? 'confirmed-unconfirmed' : STEP_CODE[stepOf(row)]
}
const OTHER_STATE_CODE = Object.freeze({ candidate: 'candidate-unanswered', rejected: 'left-out-rejected' })

// escape.recall: one reason code per escape (SPEC-data-accuracy §4.5); the hit follows the code.
// Won't Fix wins over a confirmed escape (§4.2): not real → left out, unconfirmed → pending, real →
// a miss at whatever step it slipped through. A rejected escape is left out.
const recallCode = (row) => {
  const state = effectiveEscapeState(row)
  if (state === 'ai-found') return aiFoundCode(row)
  if (state === 'confirmed') return escapeConfirmedCode(row)
  return lookup(OTHER_STATE_CODE, state)
}
const RECALL_HIT = Object.freeze({
  'ai-found-real': true, 'ai-found-unconfirmed': null, 'confirmed-unconfirmed': null, 'candidate-unanswered': null,
  ...Object.fromEntries(Object.values(STEP_CODE).map((code) => [code, false])),
})
// The hit on any row, corrected or not: OUTSIDE when it is not a unit. Also unit's hitOf, so
// "corrected" means the answer changed the outcome (SPEC-data-accuracy §4.4).
const hitOfCode = (code) => (code && Object.hasOwn(RECALL_HIT, code) ? RECALL_HIT[code] : OUTSIDE)
const recallHit = (row) => hitOfCode(recallCode(row))
const recallUnits = (rows) => splitLeftOut(escapeRows(rows).flatMap((row) => {
  const code = recallCode(row)
  return code ? [unit(row, hitOfCode(code), recallHit, reasonFrom(ESCAPE_REASONS, code, row))] : []
}))

export const stepOf = (row) => (MISSED_STEPS.includes(row.facts.missedAt) ? row.facts.missedAt : NOT_GIVEN)
const countSteps = (confirmed) => confirmed.reduce((acc, row) => ({ ...acc, [stepOf(row)]: acc[stepOf(row)] + 1 }), ZERO_STEPS)

// Confirmed escapes per missed-at step; an escape with no step yet is 'not-given'.
export const escapesByStep = (rows) => countSteps(escapeRows(rows).filter(isConfirmed))

// The same split per ISO week (Monday) of the created day, oldest first.
export const escapesByStepWeekly = (rows) => {
  const confirmed = escapeRows(rows).filter(isConfirmed)
  const weeks = [...new Set(confirmed.map((r) => weekStart(r.date)))].sort()
  return weeks.map((week) => ({ week, counts: countSteps(confirmed.filter((r) => weekStart(r.date) === week)) }))
}

// Confirmed escapes per code bucket of a signed codebook, every bucket present (zero-filled).
const zeroCodes = (codebook) => Object.fromEntries([...codebook.codes.map((c) => c.code), CODE_RETIRED, NOT_CODED].map((c) => [c, 0]))
export const countCodes = (codebook, confirmed) => confirmed.reduce((acc, row) => {
  const code = codeBucket(codebook, row.facts.escapeCode)
  return { ...acc, [code]: acc[code] + 1 }
}, zeroCodes(codebook))

// Keys of marked defects carrying both an AI claim label and ai-missed (settle's escapeConflict).
const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
export const labelConflicts = (rows) =>
  rows.filter((r) => inEscapePopulation(r) && r.facts.escapeConflict === true).map((r) => r.id.slice('defect:'.length)).sort(byKey)

const kept = (units, ctx) => (ctx.unitFilter ? units.filter((u) => ctx.unitFilter(u.row)) : units)

const byStepMetric = (rows, ctx) => {
  const units = escapeRows(rows).filter(isConfirmed).map((r) => unit(r, true))
  const result = buildResult(catalogEntry('escape.by-step'), units, ctx)
  return { ...result, byStep: countSteps(kept(units, ctx).map((u) => u.row)) }
}

// Live once a signed codebook is in ctx (metrics/codebook.mjs); until then NO_CODEBOOK. A code
// no longer in the codebook counts under code-retired until recoded; no code → not-coded.
const byCodeMetric = (rows, ctx) => {
  const entry = catalogEntry('escape.by-code')
  if (!ctx.codebook) return buildUnavailable(entry, 'NO_CODEBOOK', ctx)
  const units = escapeRows(rows).filter(isConfirmed).map((r) => unit(r, true))
  const byCode = kept(units, ctx).reduce((acc, u) => {
    const code = codeBucket(ctx.codebook, u.row.facts.escapeCode)
    return { ...acc, [code]: (acc[code] ?? 0) + 1 }
  }, {})
  return { ...buildResult(entry, units, ctx), byCode }
}

export const ESCAPE_METRICS = Object.freeze({
  'escape.recall': (rows, ctx) => {
    const { units, leftOut } = recallUnits(rows)
    return buildResult(catalogEntry('escape.recall'), units, ctx, leftOut)
  },
  'escape.by-step': byStepMetric,
  'escape.by-code': byCodeMetric,
})
