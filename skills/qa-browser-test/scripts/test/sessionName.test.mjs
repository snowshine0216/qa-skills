import { describe, it, expect } from 'vitest'
import { deriveSessionName } from '../lib/sessionName.mjs'

describe('deriveSessionName', () => {
  it('returns qa-<basename> for a typical absolute runDir', () => {
    expect(deriveSessionName('/runs/qa-browser-test/BCIN-2681')).toBe('qa-BCIN-2681')
  })

  it('strips trailing slash before deriving basename', () => {
    expect(deriveSessionName('/runs/qa-browser-test/BCFR-3695/')).toBe('qa-BCFR-3695')
  })

  it('replaces characters illegal in a session name with "-"', () => {
    // playwright-cli session names must be alphanumeric / dash / underscore.
    expect(deriveSessionName('/runs/A B@C')).toBe('qa-A-B-C')
  })

  it('throws when runDir is empty or not a string', () => {
    expect(() => deriveSessionName('')).toThrow(/runDir/)
    expect(() => deriveSessionName(undefined)).toThrow(/runDir/)
  })

  it('throws when basename has no session-safe characters (avoids ambiguous "qa-")', () => {
    expect(() => deriveSessionName('/')).toThrow(/session-safe/)
    expect(() => deriveSessionName('/runs/!@#')).toThrow(/session-safe/)
  })
})
