import { describe, expect, it } from 'vitest'
import { metricStripOf } from '../../lib/view/metricStrip.mjs'

const summaries = {
  Escalated: { count: 4 },
  'Unscheduled · AI proposed': { count: 1 },
  'Unscheduled · Needs human review': { count: 2 },
  'No progress ≥14 days': { count: 28 },
}

describe('metricStripOf', () => {
  it('returns the six display cards in strip order', () => {
    expect(metricStripOf({
      totalCount: 25,
      attentionCount: 5,
      summaries,
    })).toEqual([
      { key: 'All tickets', label: 'All tickets', count: 25 },
      { key: 'Escalated', label: 'Escalated', count: 4 },
      { key: 'Needs AI or human schedule', label: 'Needs AI or human schedule', count: 5 },
      { key: 'Unscheduled · AI proposed', label: 'AI proposed', count: 1 },
      { key: 'Unscheduled · Needs human review', label: 'Needs Human review', count: 2 },
      { key: 'No progress ≥14 days', label: 'No progress ≥14 days', count: 28 },
    ])
  })

  it('treats missing summaries and counts as zero and keeps internal keys', () => {
    const cards = metricStripOf({})
    expect(cards.map((card) => card.count)).toEqual([0, 0, 0, 0, 0, 0])
    expect(cards.map((card) => card.key)).toEqual([
      'All tickets',
      'Escalated',
      'Needs AI or human schedule',
      'Unscheduled · AI proposed',
      'Unscheduled · Needs human review',
      'No progress ≥14 days',
    ])
    expect(cards.map((card) => card.label)).toEqual([
      'All tickets',
      'Escalated',
      'Needs AI or human schedule',
      'AI proposed',
      'Needs Human review',
      'No progress ≥14 days',
    ])
  })
})
