import { describe, it, expect } from 'vitest'
import { evalAssert } from '../lib/assert.mjs'

describe('evalAssert', () => {
  it('textPresent passes when observed text contains the needle', () => {
    expect(evalAssert({ textPresent: 'Cancelled' }, { text: 'Flight Cancelled' })).toBe(true)
    expect(evalAssert({ textPresent: 'XYZ' }, { text: 'Flight Cancelled' })).toBe(false)
  })

  it('downloadExists passes when file stat has size > 0', () => {
    expect(evalAssert({ downloadExists: true }, { download: { size: 2048 } })).toBe(true)
    expect(evalAssert({ downloadExists: true }, { download: { size: 0 } })).toBe(false)
    expect(evalAssert({ downloadExists: true }, { download: null })).toBe(false)
  })

  it('valueEquals trims and string-compares', () => {
    expect(evalAssert({ valueEquals: '2024' }, { value: ' 2024 ' })).toBe(true)
    expect(evalAssert({ valueEquals: '2024' }, { value: '2023' })).toBe(false)
  })

  it('elementVisible reflects observed.visible', () => {
    expect(evalAssert({ elementVisible: true }, { visible: true })).toBe(true)
    expect(evalAssert({ elementVisible: true }, { visible: false })).toBe(false)
  })

  it('throws on an unknown assert spec', () => {
    expect(() => evalAssert({ bogus: 1 }, {})).toThrow(/Unknown assert/)
  })
})
