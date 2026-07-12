import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { judgeAgreement } from '../lib/goldenOracle.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CALIBRATION_PATH = join(__dirname, '..', 'goldens', 'BCIN-8337.calibration.json')

describe('judgeAgreement', () => {
  const labels = [{ leaf: 'A', label: 'covered' }, { leaf: 'B', label: 'missed' }, { leaf: 'C', label: 'covered' }]
  it('trusts a judge that agrees >= 90%', () => {
    const verdicts = [{ leaf: 'A', verdict: 'covered' }, { leaf: 'B', verdict: 'missed' }, { leaf: 'C', verdict: 'covered' }]
    const out = judgeAgreement(verdicts, labels)
    expect(out.agreement).toBe(1)
    expect(out.trusted).toBe(true)
  })
  it('flags untrusted below 90%', () => {
    const verdicts = [{ leaf: 'A', verdict: 'missed' }, { leaf: 'B', verdict: 'missed' }, { leaf: 'C', verdict: 'missed' }]
    const out = judgeAgreement(verdicts, labels)
    expect(out.trusted).toBe(false)
  })
})

// Real fixture: the committed BCIN-8337.calibration.json (hand-labeled once against the
// real golden plan, spec §6). No mocking — reads the actual file the trust gate replays.
describe('judgeAgreement against the committed BCIN-8337 calibration set', () => {
  const calibration = JSON.parse(readFileSync(CALIBRATION_PATH, 'utf8'))

  it('has 15-20 hand-labeled rows with rubric_version v2 and a documented basis each', () => {
    expect(calibration.rubric_version).toBe('v2')
    expect(calibration.labels.length).toBeGreaterThanOrEqual(15)
    expect(calibration.labels.length).toBeLessThanOrEqual(20)
    calibration.labels.forEach((l) => {
      expect(['covered', 'missed']).toContain(l.label)
      expect(typeof l.basis).toBe('string')
      expect(l.basis.length).toBeGreaterThan(0)
    })
  })

  // Task 6.4 fix round: every real leaf (all but the negative control) must be the
  // path-qualified rendered form ("Parent > ... > Leaf"), not a bare basename that
  // could collide with a same-named leaf elsewhere in the tree.
  it('every non-negative-control leaf is a path-qualified string', () => {
    calibration.labels
      .filter((l) => !l.leaf.includes('unrelated marketing dashboard'))
      .forEach((l) => expect(l.leaf).toMatch(/ > /))
  })

  it('trusts a judge that reproduces every hand label exactly', () => {
    const verdicts = calibration.labels.map((l) => ({ leaf: l.leaf, verdict: l.label }))
    const out = judgeAgreement(verdicts, calibration.labels)
    expect(out.agreement).toBe(1)
    expect(out.trusted).toBe(true)
  })

  it('flags untrusted a judge that hallucinates the negative-control leaf as covered plus one more miss', () => {
    const verdicts = calibration.labels.map((l) => ({ leaf: l.leaf, verdict: l.label }))
    const negControlIdx = verdicts.findIndex((v) => v.leaf.includes('unrelated marketing dashboard'))
    verdicts[negControlIdx] = { ...verdicts[negControlIdx], verdict: 'covered' }
    verdicts[0] = { ...verdicts[0], verdict: verdicts[0].verdict === 'covered' ? 'missed' : 'covered' }
    const out = judgeAgreement(verdicts, calibration.labels)
    expect(out.agreement).toBeLessThan(0.9)
    expect(out.trusted).toBe(false)
  })

  // Adversarial baseline: a judge that never reads the plan and always answers 'missed'
  // still lands close to the trust threshold because the set is skewed 5-covered/14-missed.
  // This pins that the skew alone doesn't make the gate pass — the trivial judge still
  // fails trust, so the 90% threshold is doing real discriminative work here.
  it('flags untrusted a trivial always-missed judge, pinning the skew does not make the gate trivially passable', () => {
    const verdicts = calibration.labels.map((l) => ({ leaf: l.leaf, verdict: 'missed' }))
    const out = judgeAgreement(verdicts, calibration.labels)
    const missedCount = calibration.labels.filter((l) => l.label === 'missed').length
    expect(missedCount).toBe(14)
    expect(calibration.labels.length).toBe(19)
    expect(out.agreement).toBeCloseTo(14 / 19, 10)
    expect(out.trusted).toBe(false)
  })
})
