import { describe, it, expect } from 'vitest'
import { deriveSessionName } from '../lib/sessionName.mjs'
import { deriveLaneSessionName, laneSessionNames, DEFAULT_LANES, MAX_LANES } from '../lib/sessionName.mjs'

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

describe('deriveLaneSessionName', () => {
  it('returns qa-<run>-w<k> for a lane index', () => {
    expect(deriveLaneSessionName('/runs/qa-browser-test/BCED-4819', 1)).toBe('qa-BCED-4819-w1')
    expect(deriveLaneSessionName('/runs/qa-browser-test/BCED-4819', 5)).toBe('qa-BCED-4819-w5')
  })

  it('produces a safe shell token even from a messy run dir', () => {
    expect(deriveLaneSessionName('/runs/A B@C', 2)).toBe('qa-A-B-C-w2')
  })

  it('throws on a non-positive-integer lane index', () => {
    expect(() => deriveLaneSessionName('/runs/r', 0)).toThrow(/lane/)
    expect(() => deriveLaneSessionName('/runs/r', 1.5)).toThrow(/lane/)
  })
})

describe('laneSessionNames', () => {
  it('returns N lane names w1..wN', () => {
    expect(laneSessionNames('/runs/r', 3)).toEqual(['qa-r-w1', 'qa-r-w2', 'qa-r-w3'])
  })

  it('defaults to DEFAULT_LANES (4) when n is missing', () => {
    expect(laneSessionNames('/runs/r')).toHaveLength(DEFAULT_LANES)
    expect(DEFAULT_LANES).toBe(4)
  })

  it('caps at MAX_LANES (5)', () => {
    expect(laneSessionNames('/runs/r', 99)).toHaveLength(MAX_LANES)
    expect(MAX_LANES).toBe(5)
  })

  it('clamps n below 1 up to 1 lane', () => {
    expect(laneSessionNames('/runs/r', 0)).toEqual(['qa-r-w1'])
  })
})
