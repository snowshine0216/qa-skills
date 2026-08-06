import { describe, it, expect } from 'vitest'
import {
  resolvePhase5aReviewSeed,
  isPhase5aReviewSeedEnabled,
  nextPhase5aReviewSeedStamp,
  phase5aReviewSeedContradictsEnv,
  PHASE5A_REVIEW_SEED_UNSET_ERROR,
} from '../../lib/promptDrafting/phase5aReviewSeedEnv.mjs'

describe('resolvePhase5aReviewSeed', () => {
  it("returns true only for exactly '1'", () => {
    expect(resolvePhase5aReviewSeed({ FQPO_PHASE5A_REVIEW_SEED: '1' })).toBe(true)
  })

  it('production unset resolves to false', () => {
    expect(resolvePhase5aReviewSeed({}, { mode: 'production' })).toBe(false)
    expect(resolvePhase5aReviewSeed({ FQPO_PHASE5A_REVIEW_SEED: '' }, { mode: 'production' })).toBe(false)
  })

  it("returns false for '0'", () => {
    expect(resolvePhase5aReviewSeed({ FQPO_PHASE5A_REVIEW_SEED: '0' })).toBe(false)
  })

  it('benchmark unset rejects with typed error', () => {
    expect(() => resolvePhase5aReviewSeed({}, { mode: 'benchmark' })).toThrow(PHASE5A_REVIEW_SEED_UNSET_ERROR)
    try {
      resolvePhase5aReviewSeed({ FQPO_PHASE5A_REVIEW_SEED: '  ' }, { mode: 'benchmark' })
    } catch (error) {
      expect(error.code).toBe('PHASE5A_REVIEW_SEED_UNSET')
      return
    }
    throw new Error('expected throw')
  })

  it('trims whitespace around 0|1', () => {
    expect(resolvePhase5aReviewSeed({ FQPO_PHASE5A_REVIEW_SEED: ' 1 ' })).toBe(true)
    expect(resolvePhase5aReviewSeed({ FQPO_PHASE5A_REVIEW_SEED: ' 0 ' })).toBe(false)
  })
})

describe('sticky phase5a_review_seed_enabled stamp', () => {
  it('reads an existing boolean stamp and never consults live env', () => {
    expect(isPhase5aReviewSeedEnabled({ phase5a_review_seed_enabled: true })).toBe(true)
    expect(isPhase5aReviewSeedEnabled({ phase5a_review_seed_enabled: false })).toBe(false)
    expect(nextPhase5aReviewSeedStamp(
      { phase5a_review_seed_enabled: false },
      { FQPO_PHASE5A_REVIEW_SEED: '1' },
    )).toBe(false)
    expect(nextPhase5aReviewSeedStamp(
      { phase5a_review_seed_enabled: true },
      { FQPO_PHASE5A_REVIEW_SEED: '0' },
    )).toBe(true)
  })

  it('seeds from env on first stamp (production unset -> false)', () => {
    expect(nextPhase5aReviewSeedStamp({}, { FQPO_PHASE5A_REVIEW_SEED: '1' })).toBe(true)
    expect(nextPhase5aReviewSeedStamp({}, {}, { mode: 'production' })).toBe(false)
  })

  it('detects resume-time env contradiction without flipping the stamp', () => {
    const task = { phase5a_review_seed_enabled: true }
    expect(phase5aReviewSeedContradictsEnv(task, { FQPO_PHASE5A_REVIEW_SEED: '0' })).toBe(true)
    expect(nextPhase5aReviewSeedStamp(task, { FQPO_PHASE5A_REVIEW_SEED: '0' })).toBe(true)
  })

  it('no prior stamp is never a contradiction', () => {
    expect(phase5aReviewSeedContradictsEnv({}, { FQPO_PHASE5A_REVIEW_SEED: '1' })).toBe(false)
  })
})
