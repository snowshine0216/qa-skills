import { describe, it, expect } from 'vitest'
import { compareVersions, isPlatformVersion, newestVersion } from '../../../lib/adapters/wdio-jenkins/versionOrder.mjs'

describe('compareVersions (numeric by dotted parts)', () => {
  it.each([
    ['11.6.1200.0167', '11.6.1200.0162', 1],
    ['11.6.1200.0162', '11.6.1200.0167', -1],
    ['11.10', '11.9', 1],
    ['11.9', '11.10', -1],
    ['11.6.1200.0167', '11.6.1200.167', 0],
    ['11.6', '11.6.0', 0],
    ['11.6.1', '11.6', 1],
  ])('%s vs %s → %i', (a, b, expected) => {
    expect(compareVersions(a, b)).toBe(expected)
  })

  it('falls back to text order for a non-numeric part', () => {
    expect(compareVersions('11.6.b', '11.6.a')).toBe(1)
  })
})

describe('isPlatformVersion', () => {
  it('a non-empty string is a version; null, undefined and empty are not', () => {
    expect(isPlatformVersion('11.6.1200.0167')).toBe(true)
    expect([null, undefined, '', '   ', 7].map(isPlatformVersion)).toEqual([false, false, false, false, false])
  })
})

describe('newestVersion', () => {
  it('picks the numerically newest and ignores empty versions', () => {
    expect(newestVersion(['11.9', null, '', '11.10', '11.6.1200.0167'])).toBe('11.10')
    expect(newestVersion(['11.6.1200.0162', '11.6.1200.0167'])).toBe('11.6.1200.0167')
  })

  it('is null when no version is present', () => {
    expect(newestVersion([null, ''])).toBeNull()
    expect(newestVersion([])).toBeNull()
  })
})
