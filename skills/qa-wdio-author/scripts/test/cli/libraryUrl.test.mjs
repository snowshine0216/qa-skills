import { describe, it, expect } from 'vitest'
import { canonicalizeLibraryUrl } from '../../lib/cli/libraryUrl.mjs'

const U6BTX = 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
const PQ2SM = 'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'

describe('canonicalizeLibraryUrl', () => {
  it('accepts the production Library URLs and keeps a trailing slash', () => {
    expect(canonicalizeLibraryUrl(U6BTX)).toBe(U6BTX)
    expect(canonicalizeLibraryUrl(PQ2SM)).toBe(PQ2SM)
  })

  it('adds a trailing slash when the pathname omits one', () => {
    expect(canonicalizeLibraryUrl(
      'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary',
    )).toBe(U6BTX)
  })

  it('rejects http', () => {
    expect(() => canonicalizeLibraryUrl('http://example.com/MicroStrategyLibrary/'))
      .toThrow(/https/i)
  })

  it('rejects userinfo', () => {
    expect(() => canonicalizeLibraryUrl(
      'https://user:pass@example.com/MicroStrategyLibrary/',
    )).toThrow(/userinfo/i)
  })

  it('rejects a URL whose path is not a MicroStrategy Library path', () => {
    expect(() => canonicalizeLibraryUrl('https://example.com/other/'))
      .toThrow(/MicroStrategyLibrary/)
  })
})
