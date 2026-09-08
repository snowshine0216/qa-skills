import { describe, expect, it } from 'vitest'
import { OPERATING_BUDGET } from '../../lib/review/schema.mjs'
import { drawOperatingCycle } from '../../lib/review/sampling.mjs'

const rngZero = () => ({ unit: () => 0 })

const row = (key, reasons, extra = {}) => Object.freeze({
  key,
  routingReasons: Object.freeze([...reasons]),
  inclusionProbability: extra.inclusionProbability ?? null,
  owner: extra.owner ?? 'reviewer-1',
  age: extra.age ?? 1,
  ...extra,
})

const keys = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix}-${String(i + 1).padStart(2, '0')}`)

describe('drawOperatingCycle', () => {
  it('REV-02 Low-confidence/exception queue consumes its allocation → protected random audit still samples (randomCount stays 8)', () => {
    const proposals = [
      ...keys('R', 15).map((key) => row(key, ['random', 'high-confidence'], {
        autoCandidate: true,
        inclusionProbability: 8 / 15,
      })),
      ...keys('E', 20).map((key) => row(key, ['exception', 'uncertainty'])),
      ...keys('I', 10).map((key) => row(key, ['impact', 'novelty'])),
    ]
    const frozen = Object.freeze(proposals.map((item) => item))
    const result = drawOperatingCycle({ proposals: frozen, rng: rngZero() })
    expect(result.randomCount).toBe(OPERATING_BUDGET.random)
    expect(result.exceptionCount).toBe(OPERATING_BUDGET.exceptions)
    expect(result.impactCount).toBe(OPERATING_BUDGET.impact)
    expect(result.selected).toHaveLength(20)
  })

  it('operating cycle 8/8/4, random first, unused priority slots fill with random, mandatory overflow pending and cannot consume protected random slots', () => {
    const random = keys('R', 20).map((key) => row(key, ['random'], {
      autoCandidate: true,
      highConfidence: true,
      inclusionProbability: 0.4,
    }))
    const exceptions = keys('E', 2).map((key) => row(key, ['exception', 'uncertainty']))
    const impact = [row('I-01', ['impact'])]
    const mandatory = [
      row('M-01', ['mandatory', 'executive-escalation'], { owner: 'duty', age: 4 }),
      row('M-02', ['mandatory', 'outage'], { owner: 'duty', age: 9 }),
      row('M-03', ['failed-gate', 'unvalidated-group'], { owner: 'gate', age: 2 }),
    ]
    const result = drawOperatingCycle({
      proposals: [...random, ...exceptions, ...impact, ...mandatory],
      rng: rngZero(),
    })
    expect(result.exceptionCount).toBe(2)
    expect(result.impactCount).toBe(1)
    expect(result.randomCount).toBe(17)
    expect(result.selected).toHaveLength(20)
    expect(result.selected.every((item) => !item.key.startsWith('M-'))).toBe(true)
    expect(result.pending).toEqual([
      { key: 'M-01', owner: 'duty', reason: 'executive-escalation', age: 4 },
      { key: 'M-02', owner: 'duty', reason: 'outage', age: 9 },
      { key: 'M-03', owner: 'gate', reason: 'failed-gate', age: 2 },
    ])
    const selectedKeys = result.selected.map((item) => item.key)
    expect(new Set(selectedKeys).size).toBe(selectedKeys.length)
    const randomRow = result.selected.find((item) => item.key.startsWith('R-'))
    expect(randomRow.inclusionProbability).toBe(0.4)
    expect(randomRow.routingReasons).toContain('random')
  })

  it('merges duplicate keys without mutating routing reason arrays', () => {
    const first = row('BCIN-1', ['random'], { autoCandidate: true, inclusionProbability: 0.5 })
    const second = row('BCIN-1', ['exception', 'uncertainty'])
    const result = drawOperatingCycle({
      proposals: [first, second, row('R-02', ['random'], { autoCandidate: true })],
      rng: rngZero(),
      budget: { random: 2, exceptions: 0, impact: 0 },
    })
    const kept = result.selected.find((item) => item.key === 'BCIN-1')
    expect(kept.routingReasons).toEqual(['random', 'exception', 'uncertainty'])
    expect(first.routingReasons).toEqual(['random'])
  })
})
