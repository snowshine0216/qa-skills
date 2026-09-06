import { describe, expect, it } from 'vitest'
import { projectRanking } from '../../lib/projection/rank.mjs'
import { trendsRecord } from './fixtures/record.mjs'

const emptySplits = {
  escalated: { yes: 0, no: 1 },
  regression: { yes: 0, no: 1 },
  done: { yes: 1, no: 0 },
}

describe('projectRanking', () => {
  it('returns an empty series and 100% unlabeled caption when nothing is labeled', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001' }),
      trendsRecord({ key: 'BCFR-T002' }),
    ]
    expect(projectRanking(records, 'deliverySurface')).toEqual({
      field: 'deliverySurface',
      labeled: 0,
      unlabeled: 2,
      unlabeledRate: 1,
      caption: '0 labeled; unlabeled 100%',
      bars: [],
      more: [],
      remainderCount: 0,
    })
    expect(projectRanking(records, 'deliverySurface').bars.some((bar) => bar.slug === 'Unknown')).toBe(false)
  })

  it('counts a multi-label ticket on every token so bar totals exceed labeled', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        deliverySurface: ['Library-Report', 'Library-Dashboard'],
      }),
      trendsRecord({ key: 'BCFR-T002' }),
    ]
    const result = projectRanking(records, 'deliverySurface')
    expect(result.labeled).toBe(1)
    expect(result.unlabeled).toBe(1)
    expect(result.unlabeledRate).toBe(0.5)
    expect(result.caption).toBe('bar totals may exceed ticket count')
    expect(result.bars).toEqual([
      { slug: 'Library-Dashboard', count: 1, splits: emptySplits },
      { slug: 'Library-Report', count: 1, splits: emptySplits },
    ])
    expect(result.bars[0].count + result.bars[1].count).toBe(2)
  })

  it('keeps the top 15 tokens in bars and the rest in more', () => {
    const records = [
      ...Array.from({ length: 16 }, (_, index) => trendsRecord({
        key: `BCFR-T${String(index + 1).padStart(3, '0')}`,
        deliverySurface: [`tok-${String(index + 1).padStart(2, '0')}`],
      })),
      trendsRecord({ key: 'BCFR-T017' }),
    ]
    const result = projectRanking(records, 'deliverySurface')
    expect(result.bars).toHaveLength(15)
    expect(result.more).toHaveLength(1)
    expect(result.remainderCount).toBe(1)
    expect(result.bars.map((bar) => bar.slug)).toEqual([
      'tok-01',
      'tok-02',
      'tok-03',
      'tok-04',
      'tok-05',
      'tok-06',
      'tok-07',
      'tok-08',
      'tok-09',
      'tok-10',
      'tok-11',
      'tok-12',
      'tok-13',
      'tok-14',
      'tok-15',
    ])
    expect(result.more).toEqual([
      { slug: 'tok-16', count: 1, splits: emptySplits },
    ])
    expect(result.labeled).toBe(16)
    expect(result.unlabeled).toBe(1)
  })

  it('treats an empty list as unlabeled, not a bar', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001', deliverySurface: [] }),
      trendsRecord({ key: 'BCFR-T002', deliverySurface: ['Library-Report'] }),
    ]
    const result = projectRanking(records, 'deliverySurface')
    expect(result.labeled).toBe(1)
    expect(result.unlabeled).toBe(1)
    expect(result.bars).toEqual([
      { slug: 'Library-Report', count: 1, splits: emptySplits },
    ])
    expect(result.bars.some((bar) => bar.slug === '')).toBe(false)
    expect(result.bars.some((bar) => bar.slug === 'Unknown')).toBe(false)
  })

  it('counts independent splits on the records that carry a token', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        deliverySurface: ['Library-Report'],
        escalated: true,
        regression: false,
      }),
    ]
    expect(projectRanking(records, 'deliverySurface').bars).toEqual([
      {
        slug: 'Library-Report',
        count: 1,
        splits: {
          escalated: { yes: 1, no: 0 },
          regression: { yes: 0, no: 1 },
          done: { yes: 1, no: 0 },
        },
      },
    ])
  })

  it('does not emit starter tokens that never appear', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001', deliverySurface: ['Library-Prompt'] }),
    ]
    const result = projectRanking(records, 'deliverySurface')
    expect(result.bars).toEqual([
      { slug: 'Library-Prompt', count: 1, splits: emptySplits },
    ])
    expect(result.bars.some((bar) => bar.slug === 'Library-Report')).toBe(false)
    expect(result.bars.some((bar) => bar.slug === 'Library-Dashboard')).toBe(false)
  })

  it('groups a constructor token as a bar without throwing', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001', deliverySurface: ['constructor'] }),
    ]
    const result = projectRanking(records, 'deliverySurface')
    expect(result.bars).toEqual([
      { slug: 'constructor', count: 1, splits: emptySplits },
    ])
  })
})
