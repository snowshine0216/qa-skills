import { describe, expect, it } from 'vitest'
import { introductionLabels } from '../../lib/analytics/introductionDefects.mjs'

const LINEAGE_9122 = Object.freeze({
  key: 'BCIN-6936',
  source: Object.freeze({ kind: 'feature', id: 'BCIN-9122', release: '25.11' }),
})

describe('introductionLabels', () => {
  it('appends lineage Feature escapes from the authoritative customer population', () => {
    const featureKeys = Object.freeze(['BCIN-9122', 'FEAT-B'])
    const lineage = Object.freeze([LINEAGE_9122])
    const before = JSON.stringify({ featureKeys, lineage })
    const labels = introductionLabels({
      customerDefects: [{ key: 'BCIN-6936' }],
      introductions: [],
      featureKeys,
      lineage,
    })
    expect(labels.defects).toEqual([
      { couldBelongTo: ['BCIN-9122', 'FEAT-B'] },
      { linkedChangeId: 'BCIN-9122', attribution: 'resolved' },
    ])
    expect(labels.outcomeSources.complete).toBe(false)
    expect(labels.linkedChangeIdsByKey).toEqual({ 'BCIN-6936': [] })
    expect(JSON.stringify({ featureKeys, lineage })).toBe(before)
  })

  it('does not append lineage whose Feature is outside this cohort N', () => {
    const labels = introductionLabels({
      customerDefects: Object.freeze([{ key: 'C-1' }]),
      introductions: Object.freeze([
        Object.freeze({ key: 'C-1', decision: 'not-in-cohort', introducedByFeature: null }),
      ]),
      featureKeys: Object.freeze(['FEAT-1']),
      lineage: Object.freeze([
        Object.freeze({
          key: 'C-1',
          source: Object.freeze({ kind: 'feature', id: 'BCIN-9122', release: '25.11' }),
        }),
      ]),
    })
    expect(labels.defects).toEqual([{}])
    expect(labels.outcomeSources.complete).toBe(true)
    expect(labels.linkedChangeIdsByKey).toEqual({ 'C-1': [] })
  })

  it('keeps BCDA and BCED customer rows while excluding non-population lineage', () => {
    const result = introductionLabels({
      customerDefects: [{ key: 'BCDA-12' }, { key: 'BCED-14' }],
      featureKeys: ['FEAT-1'],
      lineage: [{
        key: 'BCDA-12',
        source: { kind: 'feature', id: 'FEAT-1', release: '25.12' },
      }, {
        key: 'BCED-14',
        source: { kind: 'feature', id: 'FEAT-1', release: '25.12' },
      }, {
        key: 'QAC-500',
        source: { kind: 'feature', id: 'FEAT-1', release: '25.12' },
      }],
    })

    expect(result.defects).toEqual([
      { couldBelongTo: ['FEAT-1'] },
      { couldBelongTo: ['FEAT-1'] },
      { linkedChangeId: 'FEAT-1', attribution: 'resolved' },
      { linkedChangeId: 'FEAT-1', attribution: 'resolved' },
    ])
  })

  it('does not resolve proposed or unknown lineage as a Feature escape', () => {
    const labels = introductionLabels({
      customerDefects: [{ key: 'C-1' }, { key: 'C-2' }],
      featureKeys: ['FEAT-1'],
      lineage: [
        { key: 'C-1', source: { kind: 'feature', id: 'FEAT-1', release: '25.12' }, decision: 'proposed' },
        { key: 'C-2', source: { kind: 'feature', id: 'FEAT-1', release: '25.12' }, decision: 'unknown' },
      ],
    })
    expect(labels.defects).toEqual([
      { couldBelongTo: ['FEAT-1'] },
      { couldBelongTo: ['FEAT-1'] },
    ])
    expect(labels.outcomeSources.complete).toBe(false)
  })
})
