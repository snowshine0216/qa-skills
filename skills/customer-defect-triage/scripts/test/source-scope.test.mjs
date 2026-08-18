import { describe, expect, it } from 'vitest'
import {
  EXACT_SOURCE_PROJECTS,
  LIVE_SOURCE_PROJECTS,
  hasAllowedSourceScope,
  hasExactSourceScope,
  hasLiveSourceScope,
  requireAllowedSourceScope,
  requireExactSourceScope,
} from '../lib/source-scope.mjs'

const FIVE = [...EXACT_SOURCE_PROJECTS]
const LIVE_SIX = [...LIVE_SOURCE_PROJECTS]

describe('source scope', () => {
  it('accepts the exact five-project sealed list', () => {
    expect(hasExactSourceScope(FIVE)).toBe(true)
    expect(hasLiveSourceScope(FIVE)).toBe(false)
    expect(hasAllowedSourceScope(FIVE)).toBe(true)
    expect(requireExactSourceScope(FIVE)).toBe(EXACT_SOURCE_PROJECTS)
    expect(requireAllowedSourceScope(FIVE)).toBe(EXACT_SOURCE_PROJECTS)
  })

  it('accepts the exact live six-project list', () => {
    expect(hasLiveSourceScope(LIVE_SIX)).toBe(true)
    expect(hasExactSourceScope(LIVE_SIX)).toBe(false)
    expect(hasAllowedSourceScope(LIVE_SIX)).toBe(true)
    expect(requireAllowedSourceScope(LIVE_SIX)).toBe(LIVE_SOURCE_PROJECTS)
  })

  it('rejects an unknown sixth project BCXX', () => {
    const unknown = [...FIVE, 'BCXX']
    expect(hasExactSourceScope(unknown)).toBe(false)
    expect(hasLiveSourceScope(unknown)).toBe(false)
    expect(hasAllowedSourceScope(unknown)).toBe(false)
    expect(() => requireAllowedSourceScope(unknown)).toThrow('Source scope must be exactly')
    expect(() => requireAllowedSourceScope(unknown)).toThrow('BCFR,BCED,BCDA,BCVE,BCIN')
    expect(() => requireAllowedSourceScope(unknown)).toThrow('BCFR,BCED,BCDA,BCVE,BCIN,BCSA')
  })

  it('rejects a partial project list', () => {
    expect(hasExactSourceScope(['BCFR'])).toBe(false)
    expect(hasLiveSourceScope(['BCFR'])).toBe(false)
    expect(hasAllowedSourceScope(['BCFR'])).toBe(false)
    expect(() => requireAllowedSourceScope(['BCFR'])).toThrow('Source scope must be exactly')
  })

  it('rejects BCEN in place of a sealed or live member', () => {
    const swappedFive = ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCEN']
    const swappedSix = [...FIVE, 'BCEN']
    expect(hasExactSourceScope(swappedFive)).toBe(false)
    expect(hasLiveSourceScope(swappedSix)).toBe(false)
    expect(hasAllowedSourceScope(swappedFive)).toBe(false)
    expect(hasAllowedSourceScope(swappedSix)).toBe(false)
    expect(() => requireAllowedSourceScope(swappedFive)).toThrow('Source scope must be exactly')
    expect(() => requireAllowedSourceScope(swappedSix)).toThrow('Source scope must be exactly')
  })

  it('keeps requireExactSourceScope five-only', () => {
    expect(() => requireExactSourceScope(LIVE_SIX))
      .toThrow('Source scope must be exactly BCFR,BCED,BCDA,BCVE,BCIN')
    expect(() => requireExactSourceScope(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCEN']))
      .toThrow('Source scope must be exactly BCFR,BCED,BCDA,BCVE,BCIN')
    expect(requireExactSourceScope(FIVE)).toBe(EXACT_SOURCE_PROJECTS)
  })
})
