// Owner corrections (METRICS-CATALOG §7). Pure: validation, application, export format.
// A correction never edits a source row; it is applied on read, and the latest per
// (rowId, field) wins (by `at`, then by `id`).
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

export const EXPORT_SCHEMA = 'harness-scorecard-corrections/v1'
const FIELD = /^(verdict|facts\.[A-Za-z][A-Za-z0-9_]*)$/
const VERDICTS = ['real', 'not-real']
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const isInstant = (value) => typeof value === 'string' && /T/.test(value) && !Number.isNaN(Date.parse(value))
const err = (field, code) => ({ field, code })

export const validateCorrection = (c) => {
  const errors = [
    nonEmpty(c?.id) ? null : err('id', 'REQUIRED'),
    nonEmpty(c?.rowId) ? null : err('rowId', 'REQUIRED'),
    typeof c?.field === 'string' && FIELD.test(c.field) ? null : err('field', 'NOT_ALLOWED'),
    c?.field === 'verdict' && !VERDICTS.includes(c.to) ? err('to', 'INVALID_VERDICT') : null,
    nonEmpty(c?.reason) ? null : err('reason', 'REQUIRED'),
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

export const applyCorrections = (rows, corrections) => {
  const byRow = groupByRow(corrections)
  return rows.map((row) => (byRow.has(row.id) ? applyToRow(row, byRow.get(row.id)) : row))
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
