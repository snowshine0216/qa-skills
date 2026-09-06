import { describe, expect, it } from 'vitest'
import { CUSTOMER_INDEX_SCHEMA_VERSION } from '../../lib/customer/index.mjs'
import { projectCustomerRanking } from '../../lib/customer/rank.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const emptySplits = {
  escalated: { yes: 0, no: 1 },
  regression: { yes: 0, no: 1 },
  done: { yes: 1, no: 0 },
}

const indexOf = (entries) => ({
  schemaVersion: CUSTOMER_INDEX_SCHEMA_VERSION,
  entries,
})

describe('projectCustomerRanking', () => {
  it('returns an empty series and index-missing when the index is absent', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001' }),
      trendsRecord({ key: 'BCFR-T002' }),
    ]
    expect(projectCustomerRanking(records, null)).toEqual({
      field: 'customer',
      labeled: 0,
      unlabeled: 2,
      unlabeledRate: 1,
      caption: '0 labeled; unlabeled 100%',
      reason: 'index-missing',
      hint: 'index missing; run refresh',
      bars: [],
      more: [],
      remainderCount: 0,
    })
    expect(projectCustomerRanking(records, undefined).reason).toBe('index-missing')
  })

  it('returns an empty series without index-missing when every entry is unlabeled', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001' }),
      trendsRecord({ key: 'BCFR-T002' }),
    ]
    const result = projectCustomerRanking(records, indexOf([
      { key: 'BCFR-T001', customers: [], hasServiceNowCase: false },
      { key: 'BCFR-T002', customers: [], hasServiceNowCase: false },
    ]))
    expect(result.bars).toEqual([])
    expect(result.more).toEqual([])
    expect(result.labeled).toBe(0)
    expect(result.unlabeled).toBe(2)
    expect(result.caption).toBe('0 labeled; unlabeled 100%')
    expect(result.reason).toBeUndefined()
  })

  it('counts a multi-label ticket on every customer so bar totals exceed N', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001' }),
    ]
    const result = projectCustomerRanking(records, indexOf([
      {
        key: 'BCFR-T001',
        customers: ['Acme Fixture Co', 'Beta Fixture'],
        hasServiceNowCase: false,
      },
    ]))
    expect(result.labeled).toBe(1)
    expect(result.unlabeled).toBe(0)
    const barSum = result.bars.reduce((sum, bar) => sum + bar.count, 0)
    expect(barSum).toBeGreaterThan(records.length)
    expect(barSum).toBeGreaterThan(result.labeled)
    expect(result.bars).toEqual([
      {
        slug: 'acme fixture co',
        label: 'Acme Fixture Co',
        count: 1,
        splits: emptySplits,
      },
      {
        slug: 'beta fixture',
        label: 'Beta Fixture',
        count: 1,
        splits: emptySplits,
      },
    ])
  })

  it('keeps the top 15 customers in bars and the rest in more', () => {
    const records = Array.from({ length: 16 }, (_, index) => trendsRecord({
      key: `BCFR-T${String(index + 1).padStart(3, '0')}`,
    }))
    const result = projectCustomerRanking(records, indexOf(
      records.map((record, index) => ({
        key: record.key,
        customers: [`Customer ${String(index + 1).padStart(2, '0')}`],
        hasServiceNowCase: false,
      })),
    ))
    expect(result.bars).toHaveLength(15)
    expect(result.more).toHaveLength(1)
    expect(result.remainderCount).toBe(1)
    expect(result.bars[0]).toMatchObject({
      slug: 'customer 01',
      label: 'Customer 01',
      count: 1,
    })
    expect(result.more[0]).toMatchObject({
      slug: 'customer 16',
      label: 'Customer 16',
      count: 1,
    })
  })

  it('attaches independent Escalated and Regression splits on each bar', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        escalated: true,
        regression: false,
      }),
    ]
    const result = projectCustomerRanking(records, indexOf([
      { key: 'BCFR-T001', customers: ['Acme Fixture Co'], hasServiceNowCase: false },
    ]))
    expect(result.bars).toEqual([
      {
        slug: 'acme fixture co',
        label: 'Acme Fixture Co',
        count: 1,
        splits: {
          escalated: { yes: 1, no: 0 },
          regression: { yes: 0, no: 1 },
          done: { yes: 1, no: 0 },
        },
      },
    ])
  })
})
