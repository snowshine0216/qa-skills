import { describe, expect, it } from 'vitest'
import {
  bonferroniAlpha,
  oneSidedBinomialLowerBound,
  qualifyGroup,
} from '../../lib/review/bounds.mjs'

const allCorrect = (n) => Array.from({ length: n }, () => Object.freeze({ originalCorrect: true }))

describe('bonferroniAlpha', () => {
  it('Bonferroni allocation of alpha 0.05 across all K groups including failed groups', () => {
    expect(bonferroniAlpha({ k: 1 })).toBe(0.05)
    expect(bonferroniAlpha({ totalAlpha: 0.05, k: 4 })).toBe(0.0125)
    const failedAndPassing = [
      { outcomes: allCorrect(59), design: { method: 'independent-binomial' } },
      { outcomes: [{ originalCorrect: false }], design: { method: 'independent-binomial' } },
    ]
    const k = failedAndPassing.length
    const alpha = bonferroniAlpha({ totalAlpha: 0.05, k })
    expect(alpha).toBe(0.025)
    const passingAlone = qualifyGroup({
      outcomes: failedAndPassing[0].outcomes,
      design: failedAndPassing[0].design,
      k: 1,
    })
    const passingWithFailedPeer = qualifyGroup({
      outcomes: failedAndPassing[0].outcomes,
      design: failedAndPassing[0].design,
      k,
    })
    expect(passingAlone.qualified).toBe(true)
    expect(passingWithFailedPeer.qualified).toBe(false)
    expect(passingWithFailedPeer.bound).toBeLessThan(0.95)
  })
})

describe('oneSidedBinomialLowerBound', () => {
  it('independent-binomial zero-error n=59 → lower bound ≥ 0.95; n=30 → bound < 0.95', () => {
    const n59 = oneSidedBinomialLowerBound({ successes: 59, n: 59, alpha: 0.05 })
    const n30 = oneSidedBinomialLowerBound({ successes: 30, n: 30, alpha: 0.05 })
    expect(n59).toBeGreaterThanOrEqual(0.95)
    expect(n30).toBeLessThan(0.95)
    expect(n30).toBeCloseTo(0.05 ** (1 / 30), 10)
    expect(oneSidedBinomialLowerBound({ successes: 0, n: 0, alpha: 0.05 })).toBeNull()
  })
})

describe('qualifyGroup', () => {
  it('weighted/clustered design without matching bound method → no qualification', () => {
    const outcomes = allCorrect(59)
    expect(qualifyGroup({
      outcomes,
      design: { method: 'weighted' },
      k: 1,
    })).toMatchObject({ qualified: false, bound: null, reason: 'no-valid-bound' })
    expect(qualifyGroup({
      outcomes,
      design: { method: 'clustered' },
      k: 1,
    })).toMatchObject({ qualified: false, bound: null, reason: 'no-valid-bound' })
    expect(qualifyGroup({
      outcomes,
      design: { method: 'finite-population' },
      k: 1,
    })).toMatchObject({ qualified: false, bound: null, reason: 'no-valid-bound' })
  })

  it('unresolved + eligibilityError remain non-successes in the denominator', () => {
    const outcomes = [
      ...allCorrect(57),
      Object.freeze({ originalCorrect: true, unresolved: true }),
      Object.freeze({ originalCorrect: true, eligibilityError: true }),
    ]
    const report = qualifyGroup({
      outcomes,
      design: { method: 'independent-binomial' },
      k: 1,
    })
    expect(report.n).toBe(59)
    expect(report.successes).toBe(57)
    expect(report.qualified).toBe(false)
    expect(report.bound).toBeLessThan(0.95)
  })
})
