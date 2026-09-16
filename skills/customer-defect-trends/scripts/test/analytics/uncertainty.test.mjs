import { describe, expect, it } from 'vitest'
import {
  exactBinomialInterval,
  simultaneousRiskBounds,
} from '../../lib/analytics/uncertainty.mjs'

const TAIL = 0.0125
const PAIRWISE_ARM_ALPHA = 0.025
const FOUR_HYPOTHESIS_ARM_ALPHA = 0.00625

function logChoose(n, k) {
  if (k < 0 || k > n) return Number.NEGATIVE_INFINITY
  const m = Math.min(k, n - k)
  let log = 0
  for (let i = 1; i <= m; i += 1) log += Math.log(n - m + i) - Math.log(i)
  return log
}

function binomialTerm(n, k, p) {
  if (p === 0) return k === 0 ? 1 : 0
  if (p === 1) return k === n ? 1 : 0
  return Math.exp(logChoose(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p))
}

function binomialCdf(n, k, p) {
  let total = 0
  for (let i = 0; i <= k; i += 1) total += binomialTerm(n, i, p)
  return total
}

describe('exact binomial simultaneous bounds', () => {
  it('exact binomial simultaneous bounds retain multiplicity and unbounded ratios', () => {
    expect(exactBinomialInterval(0, 0, PAIRWISE_ARM_ALPHA)).toMatchObject({
      status: 'not-evaluable',
      reason: 'n-zero',
    })
    expect(exactBinomialInterval(2, 1, PAIRWISE_ARM_ALPHA)).toMatchObject({
      status: 'rejected',
      reason: 'invalid-events',
    })
    expect(exactBinomialInterval(-1, 1, PAIRWISE_ARM_ALPHA)).toMatchObject({
      status: 'rejected',
      reason: 'invalid-events',
    })

    const zeroOfOne = exactBinomialInterval(0, 1, PAIRWISE_ARM_ALPHA)
    expect(zeroOfOne.status).toBe('computed')
    expect(zeroOfOne.lo).toBe(0)
    expect(zeroOfOne.hi).toBeCloseTo(0.9875, 10)
    expect(zeroOfOne.loKind).toBe('finite')
    expect(zeroOfOne.hiKind).toBe('finite')

    const oneOfOne = exactBinomialInterval(1, 1, PAIRWISE_ARM_ALPHA)
    expect(oneOfOne.lo).toBeCloseTo(0.0125, 10)
    expect(oneOfOne.hi).toBe(1)

    const allSuccess = { n11: 1, n10: 0, n01: 0, n00: 1 }
    const pairwise = simultaneousRiskBounds(allSuccess, {
      familywiseAlpha: 0.05,
      armCount: 2,
    })
    expect(pairwise.method).toBe('simultaneous-exact-binomial-clopper-pearson')
    expect(pairwise.perArmAlpha).toBe(PAIRWISE_ARM_ALPHA)
    expect(pairwise.tailAlpha).toBe(TAIL)
    expect(pairwise.riskDifference.lo).toBeCloseTo(-97.5, 8)
    expect(pairwise.riskDifference.hi).toBeCloseTo(100, 8)
    expect(pairwise.riskRatio.lo).toBeCloseTo(0.0125 / 0.9875, 10)
    expect(pairwise.riskRatio.hiKind).toBe('unbounded')
    expect(pairwise.riskRatio.hi).toBeNull()
    expect(pairwise.riskRatio.hiReason).toBe('zero-reference-lower-bound')
    expect(JSON.stringify(pairwise)).not.toMatch(/Infinity/)

    const fourFamily = simultaneousRiskBounds(allSuccess, {
      familywiseAlpha: 0.05,
      armCount: 8,
      confirmatoryHypotheses: 4,
    })
    expect(fourFamily.perArmAlpha).toBe(FOUR_HYPOTHESIS_ARM_ALPHA)
    expect(fourFamily.perArmAlpha).not.toBe(pairwise.perArmAlpha)
    expect(fourFamily.tailAlpha).toBeCloseTo(FOUR_HYPOTHESIS_ARM_ALPHA / 2, 10)

    const zeroOfTen = exactBinomialInterval(0, 10, PAIRWISE_ARM_ALPHA)
    expect(zeroOfTen.hi).toBeCloseTo(1 - TAIL ** (1 / 10), 10)
    const tenOfTen = exactBinomialInterval(10, 10, PAIRWISE_ARM_ALPHA)
    expect(tenOfTen.lo).toBeCloseTo(TAIL ** (1 / 10), 10)

    const interior = exactBinomialInterval(3, 10, PAIRWISE_ARM_ALPHA)
    expect(binomialCdf(10, 3, interior.hi)).toBeCloseTo(TAIL, 6)
    expect(1 - binomialCdf(10, 2, interior.lo)).toBeCloseTo(TAIL, 6)
    expect(interior.lo).toBeLessThan(interior.hi)
    const complement = exactBinomialInterval(7, 10, PAIRWISE_ARM_ALPHA)
    expect(complement.lo).toBeCloseTo(1 - interior.hi, 6)
    expect(complement.hi).toBeCloseTo(1 - interior.lo, 6)
  })
})
