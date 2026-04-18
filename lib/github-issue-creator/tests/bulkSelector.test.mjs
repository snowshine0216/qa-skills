import { describe, it, expect } from 'vitest'
import { parseUserSelection } from '../bulkSelector.mjs'

describe('parseUserSelection', () => {
  it('"all" returns all indices', () => {
    expect(parseUserSelection('all', 3)).toEqual([1, 2, 3])
  })
  it('"none" or empty returns []', () => {
    expect(parseUserSelection('none', 3)).toEqual([])
    expect(parseUserSelection('', 3)).toEqual([])
    expect(parseUserSelection('  ', 3)).toEqual([])
  })
  it('"1,3,5" returns [1,3,5]', () => {
    expect(parseUserSelection('1,3,5', 5)).toEqual([1, 3, 5])
  })
  it('whitespace is tolerated', () => {
    expect(parseUserSelection('1, 3 ,5', 5)).toEqual([1, 3, 5])
  })
  it('silently drops out-of-range indices', () => {
    expect(parseUserSelection('1,99', 3)).toEqual([1])
  })
  it('silently drops non-numeric tokens', () => {
    expect(parseUserSelection('1,foo,3', 5)).toEqual([1, 3])
  })
  it('dedupes repeated selections', () => {
    expect(parseUserSelection('1,1,2', 5)).toEqual([1, 2])
  })
  it('rejects hex literals like 0x3', () => {
    expect(parseUserSelection('0x3', 10)).toEqual([])
  })
  it('rejects decimal floats like 1.0', () => {
    expect(parseUserSelection('1.0', 10)).toEqual([])
  })
  it('handles null/undefined gracefully', () => {
    expect(parseUserSelection(null, 3)).toEqual([])
    expect(parseUserSelection(undefined, 3)).toEqual([])
  })
  it('is case-insensitive for "all" and "none"', () => {
    expect(parseUserSelection('ALL', 3)).toEqual([1, 2, 3])
    expect(parseUserSelection('None', 3)).toEqual([])
  })
})
