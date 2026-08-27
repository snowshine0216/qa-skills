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
const LIVE_SEVEN = [...LIVE_SOURCE_PROJECTS]
const LIVE_SIX = [...FIVE, 'BCSA']

describe('source scope', () => {
  it('keeps the sealed five-project list unchanged', () => {
    expect(EXACT_SOURCE_PROJECTS).toEqual(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'])
    expect(hasExactSourceScope(FIVE)).toBe(true)
    expect(hasLiveSourceScope(FIVE)).toBe(false)
    expect(hasAllowedSourceScope(FIVE)).toBe(true)
    expect(requireExactSourceScope(FIVE)).toBe(EXACT_SOURCE_PROJECTS)
    expect(requireAllowedSourceScope(FIVE)).toBe(EXACT_SOURCE_PROJECTS)
  })

  it('accepts the exact live seven-project list including QAC', () => {
    expect(LIVE_SOURCE_PROJECTS).toEqual(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN', 'BCSA', 'QAC'])
    expect(hasLiveSourceScope(LIVE_SEVEN)).toBe(true)
    expect(hasExactSourceScope(LIVE_SEVEN)).toBe(false)
    expect(hasAllowedSourceScope(LIVE_SEVEN)).toBe(true)
    expect(requireAllowedSourceScope(LIVE_SEVEN)).toBe(LIVE_SOURCE_PROJECTS)
    expect(LIVE_SEVEN).toContain('QAC')
    expect(LIVE_SEVEN).toHaveLength(7)
  })

  it('rejects the former live-six list and an unknown extra project', () => {
    const unknown = [...FIVE, 'BCXX']
    expect(hasLiveSourceScope(LIVE_SIX)).toBe(false)
    expect(hasAllowedSourceScope(LIVE_SIX)).toBe(false)
    expect(() => requireAllowedSourceScope(LIVE_SIX)).toThrow('Source scope must be exactly')
    expect(hasExactSourceScope(unknown)).toBe(false)
    expect(hasLiveSourceScope(unknown)).toBe(false)
    expect(hasAllowedSourceScope(unknown)).toBe(false)
    expect(() => requireAllowedSourceScope(unknown)).toThrow('Source scope must be exactly')
    expect(() => requireAllowedSourceScope(unknown)).toThrow('BCFR,BCED,BCDA,BCVE,BCIN')
    expect(() => requireAllowedSourceScope(unknown)).toThrow('BCFR,BCED,BCDA,BCVE,BCIN,BCSA,QAC')
  })

  it('rejects a partial project list', () => {
    expect(hasExactSourceScope(['BCFR'])).toBe(false)
    expect(hasLiveSourceScope(['BCFR'])).toBe(false)
    expect(hasAllowedSourceScope(['BCFR'])).toBe(false)
    expect(() => requireAllowedSourceScope(['BCFR'])).toThrow('Source scope must be exactly')
  })

  it('rejects BCEN in place of a sealed or live member', () => {
    const swappedFive = ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCEN']
    const swappedSeven = [...FIVE, 'BCSA', 'BCEN']
    expect(hasExactSourceScope(swappedFive)).toBe(false)
    expect(hasLiveSourceScope(swappedSeven)).toBe(false)
    expect(hasAllowedSourceScope(swappedFive)).toBe(false)
    expect(hasAllowedSourceScope(swappedSeven)).toBe(false)
    expect(() => requireAllowedSourceScope(swappedFive)).toThrow('Source scope must be exactly')
    expect(() => requireAllowedSourceScope(swappedSeven)).toThrow('Source scope must be exactly')
  })

  it('keeps requireExactSourceScope five-only', () => {
    expect(() => requireExactSourceScope(LIVE_SEVEN))
      .toThrow('Source scope must be exactly BCFR,BCED,BCDA,BCVE,BCIN')
    expect(() => requireExactSourceScope(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCEN']))
      .toThrow('Source scope must be exactly BCFR,BCED,BCDA,BCVE,BCIN')
    expect(requireExactSourceScope(FIVE)).toBe(EXACT_SOURCE_PROJECTS)
  })
})
