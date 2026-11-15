import { describe, expect, it } from 'vitest'
import { rowId } from '../../lib/ledger/rowId.mjs'

describe('rowId', () => {
  it('joins lane and natural-key parts', () => {
    expect(rowId('pipeline-tc', '2026-11-10', 'DefaultView_WDIO', 'TC70781_08')).toBe('pipeline-tc:2026-11-10:DefaultView_WDIO:TC70781_08')
  })

  it('is stable for equal keys and trims whitespace', () => {
    expect(rowId('defect', ' BCIN-10526 ')).toBe(rowId('defect', 'BCIN-10526'))
  })

  it('escapes colons and percent signs inside a part so ids stay unambiguous', () => {
    expect(rowId('fix', 'a:b')).toBe('fix:a%3Ab')
    expect(rowId('fix', '50%')).toBe('fix:50%25')
    expect(rowId('fix', 'a', 'b')).not.toBe(rowId('fix', 'a:b'))
  })

  it.each([
    [['nope', 'x'], 'UNKNOWN_LANE'],
    [['defect'], 'NO_KEY_PARTS'],
    [['defect', ''], 'EMPTY_KEY_PART'],
    [['defect', null], 'EMPTY_KEY_PART'],
  ])('rejects %o with %s', (args, code) => {
    expect(() => rowId(...args)).toThrow(code)
  })
})
