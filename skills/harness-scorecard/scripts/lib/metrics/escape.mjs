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

export const MISSED_STEPS = Object.freeze(['plan', 'run', 'misclassified', 'filing', 'out-of-reach'])
export const NOT_GIVEN = 'not-given'
export const ZERO_STEPS = Object.freeze(Object.fromEntries([...MISSED_STEPS, NOT_GIVEN].map((s) => [s, 0])))
const OUTSIDE = undefined

// The escape population: defect rows settle marked. Settle sets escapeFeature with every escape
// state and corrections never set it, so a correction on a row settle no longer marks (resolved
// Duplicate, feature link removed) keeps its state but leaves every escape number, card and list.
export const inEscapePopulation = (row) => row.lane === 'defect' && Boolean(row.facts?.escapeFeature)

// The owner's free text behind an escape: the reason on the latest correction that set its state
// or the step it slipped through. A code answer (facts.escapeCode) never replaces it.
const REASON_FIELDS = Object.freeze(['facts.escapeState', 'facts.missedAt'])
export const escapeReason = (row) => (row.corrections ?? []).filter((c) => REASON_FIELDS.includes(c.field)).at(-1)?.reason ?? null

// SPEC-nft-authentic §4.6: an AI claim label settle found in Jira (escapeSettledState 'ai-found',
// which no correction touches) beats an older 'rejected' answer. 'confirmed' is never overridden;
// the answer and its reason stay in row.corrections.
export const effectiveEscapeState = (row) => {
  const state = row.facts?.escapeState
  return state === 'rejected' && row.facts?.escapeSettledState === 'ai-found' ? 'ai-found' : state
}

// Hit per escape state: true / false, null = pending, OUTSIDE = not in n at all.
const aiFoundHit = (row) => {
  const verdict = genuineness(row)
  if (verdict === 'real') return true
  return verdict === 'not-real' ? OUTSIDE : null
}
const RECALL_HIT = Object.freeze({ 'ai-found': aiFoundHit, confirmed: () => false, candidate: () => null })

export const escapeRows = (rows) => rows.filter((r) => inEscapePopulation(r) && effectiveEscapeState(r))
export const isConfirmed = (row) => effectiveEscapeState(row) === 'confirmed'

const recallUnits = (rows) => escapeRows(rows).flatMap((row) => {
  const hit = RECALL_HIT[effectiveEscapeState(row)]?.(row)
  return hit === OUTSIDE ? [] : [unit(row, hit)]
})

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
  'escape.recall': (rows, ctx) => buildResult(catalogEntry('escape.recall'), recallUnits(rows), ctx),
  'escape.by-step': byStepMetric,
  'escape.by-code': byCodeMetric,
})
