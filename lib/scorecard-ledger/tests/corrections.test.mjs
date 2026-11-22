import { describe, expect, it } from 'vitest'
import { applyCorrections, exportDocument, parseExport, validateCorrection } from '../corrections.mjs'

const correction = (overrides = {}) => ({
  id: 'c1', rowId: 'defect:BCIN-1', field: 'verdict', from: 'unconfirmed', to: 'not-real',
  reason: 'closed as config issue', actor: 'owner', at: '2026-11-14T10:00:00Z', ...overrides,
})
const row = (overrides = {}) => ({ id: 'defect:BCIN-1', lane: 'defect', facts: { resolution: 'Done', tcs: null }, ...overrides })

describe('validateCorrection', () => {
  it('accepts a verdict correction and a facts.<key> correction', () => {
    expect(validateCorrection(correction())).toEqual({ ok: true, errors: [] })
    expect(validateCorrection(correction({ field: 'facts.tcs', to: ['TC1', 'TC2'] })).ok).toBe(true)
  })

  it.each([
    [{ id: '' }, 'id:REQUIRED'],
    [{ rowId: '' }, 'rowId:REQUIRED'],
    [{ field: 'facts' }, 'field:NOT_ALLOWED'],
    [{ field: 'facts.a.b' }, 'field:NOT_ALLOWED'],
    [{ field: 'revision' }, 'field:NOT_ALLOWED'],
    [{ reason: '  ' }, 'reason:REQUIRED'],
    [{ actor: '' }, 'actor:REQUIRED'],
    [{ at: 'today' }, 'at:INVALID_INSTANT'],
    [{ field: 'verdict', to: 'maybe' }, 'to:INVALID_VERDICT'],
  ])('rejects %o', (overrides, code) => {
    const result = validateCorrection(correction(overrides))
    expect(result.errors.map((e) => `${e.field}:${e.code}`)).toContain(code)
  })

  it('caps a reason at 2000 characters, like a note', () => {
    expect(validateCorrection(correction({ reason: 'x'.repeat(2000) })).ok).toBe(true)
    expect(validateCorrection(correction({ reason: 'x'.repeat(2001) })).errors).toEqual([{ field: 'reason', code: 'TOO_LONG' }])
  })
})

describe('applyCorrections', () => {
  it('overrides facts and sets a verdict override, recording which corrections applied', () => {
    const [out] = applyCorrections([row()], [correction(), correction({ id: 'c2', field: 'facts.tcs', to: ['TC9'] })])
    expect(out.facts.tcs).toEqual(['TC9'])
    expect(out.verdictOverride).toBe('not-real')
    expect(out.corrections.map((c) => c.id)).toEqual(['c1', 'c2'])
  })

  it('latest correction per (row, field) wins by time, then by id', () => {
    const [out] = applyCorrections([row()], [
      correction({ id: 'b', to: 'real', at: '2026-11-15T00:00:00Z' }),
      correction({ id: 'a', to: 'not-real', at: '2026-11-14T00:00:00Z' }),
    ])
    expect(out.verdictOverride).toBe('real')
  })

  it('SEC-I a row id equal to an Object.prototype key is handled like any other id', () => {
    const [out] = applyCorrections([row({ id: 'constructor' }), row({ id: 'toString' })], [correction({ rowId: 'constructor' })])
    expect(out.verdictOverride).toBe('not-real')
  })

  it('keeps the row before corrections as a non-enumerable base, so JSON output does not change', () => {
    const before = row()
    const [out, plain] = applyCorrections([before, row({ id: 'defect:BCIN-2' })], [correction()])
    expect(out.base).toBe(before)
    expect(Object.keys(out)).not.toContain('base')
    expect(JSON.parse(JSON.stringify(out))).not.toHaveProperty('base')
    expect(plain.base).toBeUndefined()
  })

  it('leaves uncorrected rows untouched and never mutates its inputs', () => {
    const rows = [row(), row({ id: 'defect:BCIN-2' })]
    const corrections = [correction()]
    const frozen = structuredClone({ rows, corrections })
    const out = applyCorrections(rows, corrections)
    expect(out[1]).toEqual(rows[1])
    expect({ rows, corrections }).toEqual(frozen)
  })
})

describe('export format', () => {
  it('round-trips through parseExport and is byte-stable', () => {
    const doc = exportDocument([correction({ id: 'z' }), correction({ id: 'a' })])
    const parsed = parseExport(doc)
    expect(parsed.corrections.map((c) => c.id)).toEqual(['a', 'z'])
    expect(exportDocument(parsed.corrections)).toBe(doc)
  })

  it('rejects a document with the wrong schema and reports invalid entries', () => {
    expect(() => parseExport('{"schema":"other/v1","corrections":[]}')).toThrow('UNSUPPORTED_SCHEMA')
    const doc = JSON.stringify({ schema: 'harness-scorecard-corrections/v1', corrections: [correction(), correction({ id: 'bad', reason: '' })] })
    expect(parseExport(doc)).toMatchObject({ corrections: [expect.objectContaining({ id: 'c1' })], invalid: [expect.objectContaining({ id: 'bad' })] })
  })
})
