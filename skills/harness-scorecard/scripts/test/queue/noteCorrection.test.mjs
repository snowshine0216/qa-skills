// A note from the units panel → one corrections.jsonl line (SPEC-unit-details §2.1). Pure.
import { describe, expect, it } from 'vitest'
import { noteToCorrection } from '../../lib/queue/noteCorrection.mjs'

const rows = [{ id: 'verify:BCIN-1', lane: 'verify', facts: {} }]
const deps = { rows, now: () => '2026-11-18T10:00:00.000Z', newId: () => 'n-1' }

describe('noteToCorrection', () => {
  it('a note on a ledger row: field note, the trimmed text, actor owner', () => {
    expect(noteToCorrection({ ...deps, body: { note: { rowId: 'verify:BCIN-1', text: '  VPN was down \n' } } })).toEqual({
      ok: true, correction: { id: 'n-1', rowId: 'verify:BCIN-1', field: 'note', note: 'VPN was down', actor: 'owner', at: '2026-11-18T10:00:00.000Z' },
    })
  })
  // Code review 2026-11-18 (L1): a note on a contract TC belongs to that TC, not its whole row.
  it('a note can name the part of its row it is about (a contract TC id)', () => {
    expect(noteToCorrection({ ...deps, body: { note: { rowId: 'verify:BCIN-1', text: 'x', detail: 'BCIN-9416_03' } } }).correction.detail).toBe('BCIN-9416_03')
    expect(noteToCorrection({ ...deps, body: { note: { rowId: 'verify:BCIN-1', text: 'x', detail: '../x y' } } })).toEqual({ ok: false, status: 400, error: 'NOTE_DETAIL_INVALID' })
  })
  it('keeps line breaks and tabs, drops other control characters, C1 controls and bidi or zero-width marks', () => {
    expect(noteToCorrection({ ...deps, body: { note: { rowId: 'verify:BCIN-1', text: 'a\nb\tc\u0007d' } } }).correction.note).toBe('a\nb\tcd')
    expect(noteToCorrection({ ...deps, body: { note: { rowId: 'verify:BCIN-1', text: 'x\u0085\u202ey\u2066z\u200b\u2028w' } } }).correction.note).toBe('xyzw')
  })
  it.each([
    [{ note: { rowId: 'verify:BCIN-1', text: '   ' } }, 400, 'NOTE_REQUIRED'],
    [{ note: { rowId: 'verify:BCIN-1', text: 'x'.repeat(2001) } }, 400, 'NOTE_TOO_LONG'],
    [{ note: { rowId: 'verify:BCIN-9', text: 'x' } }, 404, 'UNKNOWN_ROW'],
    [{ note: { rowId: 7, text: 'x' } }, 400, 'NOTE_REQUIRED'],
    [{ note: 'x' }, 400, 'NOTE_REQUIRED'],
  ])('%j → %i %s', (body, status, error) => {
    expect(noteToCorrection({ ...deps, body })).toEqual({ ok: false, status, error })
  })
})
