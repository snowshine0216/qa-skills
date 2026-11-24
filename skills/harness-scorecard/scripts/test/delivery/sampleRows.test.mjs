// Stored samples → one delivery-sample row per sampled attribution (SPEC-feature-delivery §5.3, T7). Pure.
// The rows are derived on read from delivery-samples.jsonl (never stored in the ledger); their ids are
// stable per (release, sample at, defect, feature), so the owner's answer is a correction on that row.
import { describe, expect, it } from 'vitest'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { hasUnanswered, latestSampleRows, SAMPLE_LANE, sampleRowId, sampleRows } from '../../lib/delivery/sampleRows.mjs'

const AT1 = '2026-11-24T09:00:00.000Z'
const AT2 = '2026-11-25T09:00:00.000Z'
const att = (defectKey, featureKey, method = 'jira', metric = 'customer.by-feature') => ({ defectKey, featureKey, metric, method, reason: `why ${defectKey}` })
const line = (at, release, attributions, seed = 7) => ({ at, release, seed, features: [...new Set(attributions.map((a) => a.featureKey))], attributions })

const LINES = [
  line(AT1, '26.12', [att('BCVE-10755', 'BCVE-10892'), att('BCVE-10904', 'BCVE-10892')]),
  line(AT2, '26.12', [att('BCDA-12528', 'BCDA-12220', 'jira', 'regression.after-delivery')]),
  line(AT1, '27.1', [att('BICP-114', 'BICP-50')]),
]

const answer = (rowId, to) => ({ id: `c-${rowId}`, rowId, field: 'facts.attributionCheck', from: null, to, reason: 'checked', actor: 'owner', at: '2026-11-26T00:00:00.000Z' })

describe('sampleRows', () => {
  it('one row per sampled attribution, with a stable id that escapes the instant', () => {
    const rows = sampleRows(LINES)
    expect(rows).toHaveLength(4)
    expect(rows[0]).toMatchObject({
      id: 'delivery-sample:26.12:2026-11-24T09%3A00%3A00.000Z:BCVE-10755:BCVE-10892', lane: SAMPLE_LANE, date: '2026-11-24', project: 'BCVE',
      view: null, job: null, model: null,
      facts: { release: '26.12', sampleAt: AT1, seed: 7, defectKey: 'BCVE-10755', featureKey: 'BCVE-10892', metric: 'customer.by-feature', method: 'jira', reason: 'why BCVE-10755' },
      source: { kind: 'delivery-sample', ref: `delivery-samples.jsonl:26.12:${AT1}`, hash: null, readAt: AT1 },
    })
    expect(rows[0].id).toBe(sampleRowId('26.12', AT1, 'BCVE-10755', 'BCVE-10892'))
  })

  it('skips a malformed line or attribution instead of failing the read', () => {
    const rows = sampleRows([{ at: 'yesterday', release: '26.12', attributions: [] }, null, line(AT1, '26.x', [att('A-1', 'B-1')]), line(AT1, '26.12', [att('A-1', 'B-1'), { defectKey: 'A-2' }])])
    expect(rows.map((r) => r.facts.defectKey)).toEqual(['A-1'])
  })
})

describe('latestSampleRows and hasUnanswered', () => {
  it('the latest sample of the release only', () => {
    const rows = sampleRows(LINES)
    expect(latestSampleRows(rows, '26.12').map((r) => r.facts.defectKey)).toEqual(['BCDA-12528'])
    expect(latestSampleRows(rows, '27.1').map((r) => r.facts.defectKey)).toEqual(['BICP-114'])
    expect(latestSampleRows(rows, '26.9')).toEqual([])
  })

  it('a release whose latest sample still has an unanswered attribution; "can\'t tell" counts as answered', () => {
    const rows = sampleRows(LINES)
    expect(hasUnanswered(rows, '26.12')).toBe(true)
    expect(hasUnanswered(rows, '26.9')).toBe(false)
    const answered = applyCorrections(rows, [answer(sampleRowId('26.12', AT2, 'BCDA-12528', 'BCDA-12220'), 'cant-tell')])
    expect(hasUnanswered(answered, '26.12')).toBe(false)
  })
})
