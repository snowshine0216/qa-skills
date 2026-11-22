// Owner corrections (METRICS-CATALOG §7). Pure: validation, application, export format.
// A correction never edits a source row; it is applied on read, and the latest per
// (rowId, field) wins (by `at`, then by `id`).
import { canonicalLeanJson } from '../canonical-json.mjs'
import { FREE_TEXT_MAX_CHARS } from './freeText.mjs'

export const EXPORT_SCHEMA = 'harness-scorecard-corrections/v1'
// field `note` (SPEC-unit-details §2.1): the owner's free text on a unit, in `note`; it is kept apart
// from the answers on read (row.notes), so it never changes a fact, a verdict or a number.
const FIELD = /^(verdict|note|facts\.[A-Za-z][A-Za-z0-9_]*)$/
export const NOTE_MAX_CHARS = FREE_TEXT_MAX_CHARS
const VERDICTS = ['real', 'not-real']
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const isInstant = (value) => typeof value === 'string' && /T/.test(value) && !Number.isNaN(Date.parse(value))
const err = (field, code) => ({ field, code })

// A note's text and every other correction's reason are the owner's free text: required, capped.
const textError = (field, text) => {
  if (!nonEmpty(text)) return err(field, 'REQUIRED')
  return text.length > FREE_TEXT_MAX_CHARS ? err(field, 'TOO_LONG') : null
}

export const validateCorrection = (c) => {
  const errors = [
    nonEmpty(c?.id) ? null : err('id', 'REQUIRED'),
    nonEmpty(c?.rowId) ? null : err('rowId', 'REQUIRED'),
    typeof c?.field === 'string' && FIELD.test(c.field) ? null : err('field', 'NOT_ALLOWED'),
    c?.field === 'verdict' && !VERDICTS.includes(c.to) ? err('to', 'INVALID_VERDICT') : null,
    c?.field === 'note' ? textError('note', c.note) : textError('reason', c?.reason),
    nonEmpty(c?.actor) ? null : err('actor', 'REQUIRED'),
    isInstant(c?.at) ? null : err('at', 'INVALID_INSTANT'),
  ].filter(Boolean)
  return { ok: errors.length === 0, errors }
}

const byTimeThenId = (a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)

// Maps, not plain objects: a row id or field like "constructor" must not hit Object.prototype.
const latestPerField = (corrections) =>
  new Map([...corrections].sort(byTimeThenId).map((c) => [c.field, c]))

// The row before corrections stays reachable as row.base (not enumerable, so JSON output is
// unchanged): a metric compares a unit's outcome on both to tell whether an answer changed it.
const applyToRow = (row, corrections) => {
  const latest = latestPerField(corrections)
  const factOverrides = Object.fromEntries([...latest.values()].filter((c) => c.field.startsWith('facts.')).map((c) => [c.field.slice(6), c.to]))
  const corrected = {
    ...row,
    facts: { ...row.facts, ...factOverrides },
    verdictOverride: latest.get('verdict')?.to ?? null,
    corrections: [...corrections].sort(byTimeThenId),
  }
  return Object.defineProperty(corrected, 'base', { value: row, enumerable: false })
}

const groupByRow = (corrections) =>
  corrections.reduce((map, c) => new Map(map).set(c.rowId, [...(map.get(c.rowId) ?? []), c]), new Map())

// Notes ride on row.notes, oldest first; the row before corrections stays reachable as row.base.
const isNote = (c) => c.field === 'note'
const withNotes = (row, notes) => {
  if (!notes) return row
  const noted = { ...row, notes: [...notes].sort(byTimeThenId).map(({ id, note, at, detail }) => ({ id, note, at, ...(detail ? { detail } : {}) })) }
  return Object.defineProperty(noted, 'base', { value: row.base ?? row, enumerable: false })
}

export const applyCorrections = (rows, corrections) => {
  const answers = groupByRow(corrections.filter((c) => !isNote(c)))
  const notes = groupByRow(corrections.filter(isNote))
  return rows.map((row) => withNotes(answers.has(row.id) ? applyToRow(row, answers.get(row.id)) : row, notes.get(row.id)))
}

export const exportDocument = (corrections) =>
  canonicalLeanJson({ schema: EXPORT_SCHEMA, corrections: [...corrections].sort((a, b) => a.id.localeCompare(b.id)) })

export const parseExport = (text) => {
  const doc = JSON.parse(text)
  if (doc?.schema !== EXPORT_SCHEMA || !Array.isArray(doc.corrections)) throw new Error(`UNSUPPORTED_SCHEMA: ${doc?.schema}`)
  const checked = doc.corrections.map((c) => ({ c, check: validateCorrection(c) }))
  return {
    corrections: checked.filter((x) => x.check.ok).map((x) => x.c).sort((a, b) => a.id.localeCompare(b.id)),
    invalid: checked.filter((x) => !x.check.ok).map((x) => ({ id: x.c?.id ?? null, errors: x.check.errors })),
  }
}
