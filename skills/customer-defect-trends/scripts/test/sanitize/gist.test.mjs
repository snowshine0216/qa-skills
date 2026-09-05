import { describe, expect, it } from 'vitest'
import { assertGistClean, gistStillMatchesSanitizer } from '../../lib/sanitize/gist.mjs'

const NAMES = ['Acme Fixture Co']

describe('gistStillMatchesSanitizer', () => {
  it('is true for INC, SN, ServiceNow URL, credentials, and ticket-local names', () => {
    expect(gistStillMatchesSanitizer('see INC0012345', { names: NAMES })).toBe(true)
    expect(gistStillMatchesSanitizer('see SN8888888', { names: NAMES })).toBe(true)
    expect(gistStillMatchesSanitizer(
      'https://microstrategy.service-now.com/nav',
      { names: NAMES },
    )).toBe(true)
    expect(gistStillMatchesSanitizer('password: x leaked', { names: NAMES })).toBe(true)
    expect(gistStillMatchesSanitizer('acme fixture co cannot export', { names: NAMES })).toBe(true)
  })

  it('is false for a clean gist and does not match a name as a substring', () => {
    expect(gistStillMatchesSanitizer(
      'Coverage missed the export filter on Library-Report.',
      { names: NAMES },
    )).toBe(false)
    expect(gistStillMatchesSanitizer('AcmeSomething export', { names: NAMES })).toBe(false)
  })
})

describe('assertGistClean', () => {
  it('throws GIST_PII_REJECTED when the gist still matches', () => {
    expect(() => assertGistClean('see INC0012345', NAMES)).toThrow(/GIST_PII_REJECTED/)
    try {
      assertGistClean('see INC0012345', NAMES)
    } catch (error) {
      expect(error.code).toBe('GIST_PII_REJECTED')
    }
  })

  it('returns the gist when clean', () => {
    expect(assertGistClean('Coverage missed the export filter.', NAMES)).toBe(
      'Coverage missed the export filter.',
    )
  })
})
