// attribution.checked (SPEC-feature-delivery §5, §5.3, T7) over the sample fixture (sampleFixtures.mjs).
// Unit = a sampled attribution of the release's samples; hit = the owner answered right, miss = wrong,
// "can't tell" = left out with its reason, unanswered = pending. k / n with Wilson CI, split per method.
// Hand computation (one sample, 5 attributions):
//   6160 right (jira), 9003 wrong (causation), 9005 right (causation), BCVE-10283 can't tell (causation),
//   9004 unanswered (jira) → k / n = 2 / 3, pending 1, left out 1; causation 1 / 2, jira 1 / 1.
import { describe, expect, it } from 'vitest'
import { applyCorrections } from '../../../../../../lib/scorecard-ledger/corrections.mjs'
import { computeOne } from '../../../lib/metrics/compute.mjs'
import { catalogEntry } from '../../../lib/metrics/catalog.mjs'
import { DELIVERY_IDS } from '../../../lib/metrics/delivery/index.mjs'
import { FUNCTIONS } from '../../../lib/metrics/functions.mjs'
import { receipt } from './deliveryFixtures.mjs'
import { answerCorrections, answered, lineAt, SAMPLE_AT, withSamples } from './sampleFixtures.mjs'

const RECEIPTS = [receipt('26.12')]
const run = (rows, options = {}) => computeOne('attribution.checked', rows, { receipts: RECEIPTS, release: '26.12', includeUnits: true, ...options })
const RAW = withSamples([lineAt(SAMPLE_AT)])
const MIXED = { 'BCIN-6160': 'right', 'BCIN-9003': 'wrong', 'BCIN-9005': 'right', 'BCVE-10283': 'cant-tell' }

describe('attribution.checked: registration', () => {
  it('is a Feature delivery rate (higher is better), shown with the defect tiles and in the function', () => {
    expect(catalogEntry('attribution.checked')).toMatchObject({ kind: 'rate', better: 'higher', stage: 1, requiredSources: [], dims: ['project', 'kind', 'ai-tested'] })
    expect(DELIVERY_IDS.at(-1)).toBe('attribution.checked')
    expect(FUNCTIONS.find((f) => f.id === 'feature-delivery').metrics).toContain('attribution.checked')
  })
})

describe('attribution.checked', () => {
  it('no sample yet: unavailable, never 0, and no latest sample', () => {
    expect(run(withSamples([]))).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE', value: null, latestSample: null })
  })

  it('a sample with no answer: every unit pending; the latest sample says 0 of 5 answered', () => {
    const r = run(RAW)
    expect(r).toMatchObject({ state: 'unavailable', value: null, pending: 5, latestSample: { at: SAMPLE_AT, answered: 0, total: 5 } })
    expect(r.units.every((u) => u.hit === null && u.reason.text.includes('asked in Needs your input'))).toBe(true)
  })

  it('right = hit, wrong = miss, can\'t tell left out with its reason, unanswered pending; Wilson CI; per method', () => {
    const r = run(answered(RAW, MIXED))
    expect(r).toMatchObject({ state: 'ok', k: 2, n: 3, pending: 1, byMethod: { causation: { k: 1, n: 2 }, jira: { k: 1, n: 1 } }, latestSample: { at: SAMPLE_AT, answered: 4, total: 5 }, release: '26.12' })
    expect(r.value).toBeCloseTo(2 / 3)
    expect(r.ci).toMatchObject({ lower: expect.any(Number), upper: expect.any(Number) })
    expect(r.leftOut.map((u) => [u.row.facts.defectKey, u.reason.code])).toEqual([['BCVE-10283', 'cant-tell']])
    const unit = (key) => r.units.find((u) => u.row.facts.defectKey === key)
    expect(unit('BCIN-6160')).toMatchObject({ hit: true, corrected: true, detail: { featureKey: 'BCIN-6000', defectKey: 'BCIN-6160', method: 'jira', sampleAt: SAMPLE_AT } })
    expect(unit('BCIN-6160').reason.text).toBe('Did BCIN-6000 cause BCIN-6160? jira: parent in BCIN-6000\'s family · created 2026-10-25, after delivery 2026-10-20 · sample 2026-11-24 · you answered right ("checked the PR")')
    expect(unit('BCIN-9003')).toMatchObject({ hit: false, reason: { code: 'wrong' } })
    expect(unit('BCIN-9004')).toMatchObject({ hit: null, reason: { code: 'asked' } })
  })

  it('the next answer moves the rate and the method split', () => {
    const prior = answerCorrections(RAW, MIXED)
    const r = run(applyCorrections(RAW, answerCorrections(RAW, { 'BCIN-9004': 'wrong' }, { prior })))
    expect(r).toMatchObject({ k: 2, n: 4, pending: 0, byMethod: { causation: { k: 1, n: 2 }, jira: { k: 1, n: 2 } }, latestSample: { answered: 5, total: 5 } })
  })

  it('units are every sample of the release; the latest sample is the newest one', () => {
    const later = '2026-11-26T09:00:00.000Z'
    const raw = withSamples([lineAt(SAMPLE_AT), lineAt(later)])
    const prior = answerCorrections(RAW, MIXED) // answered while the first sample was the latest
    const r = run(applyCorrections(raw, answerCorrections(raw, { 'BCIN-6160': 'wrong' }, { sampleAt: later, prior })))
    expect(r).toMatchObject({ k: 2, n: 4, pending: 5, latestSample: { at: later, answered: 1, total: 5 } })
  })

  it('a feature filter keeps the units of that feature only; another release has none', () => {
    const rows = answered(RAW, { ...MIXED, 'BCIN-9004': 'right' })
    expect(run(rows, { filter: { feature: 'BCIN-6001' } })).toMatchObject({ k: 1, n: 1, byMethod: { causation: { k: 0, n: 0 }, jira: { k: 1, n: 1 } } })
    expect(run(rows, { release: '27.1' })).toMatchObject({ state: 'error', value: null })
  })
})
