import { describe, it, expect } from 'vitest'
import { walkRanges } from '../lib/versionWalk.mjs'

describe('walkRanges', () => {
  it('one range per start, newest first, across a version rollover', () => {
    expect(walkRanges(['11.7.0100.0001', '11.6.1200.0001'])).toEqual([
      ['11.7.0100.0001', '11.7.0100.0000'],
      ['11.6.1200.0001', '11.6.1200.0000'],
    ])
  })
  it('a fallback on the same line walks only versions not already covered', () => {
    expect(walkRanges(['11.6.1200.0002', '11.6.1200.0003'])).toEqual([
      ['11.6.1200.0002', '11.6.1200.0001', '11.6.1200.0000'],
      ['11.6.1200.0003'],
    ])
    expect(walkRanges(['11.6.1200.0002', '11.6.1200.0001'])).toEqual([['11.6.1200.0002', '11.6.1200.0001', '11.6.1200.0000']])
  })
  it('drops an unparseable fallback; an unparseable first start throws', () => {
    expect(walkRanges(['11.6.1200.0000', 'build-77'])).toEqual([['11.6.1200.0000']])
    expect(() => walkRanges(['build-77'])).toThrow("cannot parse build number 'build-77'")
  })
})
