import { describe, expect, it } from 'vitest'
import { CUSTOMER_INDEX_SCHEMA_VERSION } from '../../lib/customer/index.mjs'
import {
  bucketWithCustomers,
  customerBarKeys,
  customerRollup,
} from '../../lib/customer/membership.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const ROW_KEYS = [
  'key',
  'defectRelease',
  'reportBuild',
  'escalated',
  'regression',
  'rcaClass',
  'deliverySurface',
  'capability',
  'statusCategory',
]

const PREVIEW_ROW_KEYS = [...ROW_KEYS, 'summary', 'status', 'customers', 'jiraUrl']

const preview = {
  schemaVersion: 'customer-defect-trends-issue-preview/v1',
  entries: [
    {
      key: 'BCFR-T001',
      summary: 'Summary for BCFR-T001',
      status: 'Done',
      customers: ['Acme Fixture Co', 'Beta Fixture'],
    },
    {
      key: 'BCFR-T002',
      summary: 'Summary for BCFR-T002',
      status: 'To Do',
      customers: ['Beta Fixture'],
    },
    {
      key: 'BCFR-T003',
      summary: 'Summary for BCFR-T003',
      status: 'Done',
      customers: ['Acme Fixture Co'],
    },
  ],
}

const planted = () => [
  trendsRecord({
    key: 'BCFR-T001',
    defectRelease: 'Never',
    escalated: true,
    deliverySurface: ['Library-Report'],
  }),
  trendsRecord({
    key: 'BCFR-T002',
    defectRelease: '26.07',
    capability: ['Export'],
  }),
  trendsRecord({
    key: 'BCFR-T003',
    defectRelease: 'Never',
  }),
]

const index = {
  schemaVersion: CUSTOMER_INDEX_SCHEMA_VERSION,
  entries: [
    {
      key: 'BCFR-T001',
      customers: ['Acme Fixture Co', 'Beta Fixture'],
      hasServiceNowCase: true,
    },
    {
      key: 'BCFR-T002',
      customers: ['Beta Fixture'],
      hasServiceNowCase: false,
    },
    {
      key: 'BCFR-T003',
      customers: ['Acme Fixture Co'],
      hasServiceNowCase: false,
    },
  ],
}

const keysOf = (rowsOrRecords) => rowsOrRecords.map((item) => item.key)

describe('customerBarKeys', () => {
  it('counts a multi-label ticket on every customer bar it carries', () => {
    const acme = customerBarKeys(planted(), index, { identity: 'acme fixture co' })
    const beta = customerBarKeys(planted(), index, { identity: 'beta fixture' })
    expect(keysOf(acme)).toEqual(['BCFR-T001', 'BCFR-T003'])
    expect(keysOf(beta)).toEqual(['BCFR-T001', 'BCFR-T002'])
  })

  it('intersects membership with a Stage 2 split', () => {
    const rows = customerBarKeys(planted(), index, {
      identity: 'acme fixture co',
      split: { kind: 'escalated', side: true },
    })
    expect(keysOf(rows)).toEqual(['BCFR-T001'])
  })

  it('lists only done keys for a customer Done bar', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        defectRelease: 'Never',
        escalated: true,
        deliverySurface: ['Library-Report'],
      }),
      trendsRecord({
        key: 'BCFR-T002',
        defectRelease: '26.07',
        capability: ['Export'],
        statusCategory: 'new',
        firstToDoneAt: null,
      }),
      trendsRecord({
        key: 'BCFR-T003',
        defectRelease: 'Never',
        statusCategory: 'new',
        firstToDoneAt: null,
      }),
    ]
    const click = {
      kind: 'rank',
      overlay: 'customer',
      slug: 'acme fixture co',
      split: { kind: 'done', side: true },
    }
    expect(keysOf(customerBarKeys(records, index, {
      identity: click.slug,
      split: click.split,
    }))).toEqual(['BCFR-T001'])
    expect(keysOf(bucketWithCustomers({ records, click, index }).rows)).toEqual(['BCFR-T001'])
    expect(keysOf(customerBarKeys(records, index, {
      identity: 'acme fixture co',
      split: { kind: 'done', side: false },
    }))).toEqual(['BCFR-T003'])
  })
})

describe('customerRollup', () => {
  it('returns index-missing when the index is absent', () => {
    expect(customerRollup(['BCFR-T001'], null)).toEqual({
      customers: [],
      reason: 'index-missing',
    })
  })
})

describe('bucketWithCustomers', () => {
  it('lists customer-bar membership with preview fields and without record-only extras', () => {
    const records = planted()
    const result = bucketWithCustomers({
      records,
      click: { kind: 'rank', overlay: 'customer', slug: 'acme fixture co' },
      index,
      preview,
    })
    expect(keysOf(result.rows)).toEqual(['BCFR-T001', 'BCFR-T003'])
    expect(Object.keys(result.rows[0])).toEqual(PREVIEW_ROW_KEYS)
    expect(result.rows[0].summary).toBe('Summary for BCFR-T001')
    expect(result.rows[0].status).toBe('Done')
    expect(result.rows[0].customers).toEqual(['Acme Fixture Co', 'Beta Fixture'])
    expect(result.rows[0].jiraUrl).toBe('/browse/BCFR-T001')
    expect(result.rows[0]).not.toHaveProperty('hasServiceNowCase')
    expect(result.rows[0]).not.toHaveProperty('rcaGist')
    expect(result.rows[0]).not.toHaveProperty('issueCategory')
    expect(records[0]).not.toHaveProperty('summary')
    expect(Object.keys(records[0])).not.toContain('summary')
  })

  it('rolls up customers for a Release volume key set as that bucket only', () => {
    const result = bucketWithCustomers({
      records: planted(),
      click: { kind: 'volume', defectRelease: 'Never' },
      index,
    })
    expect(keysOf(result.rows)).toEqual(['BCFR-T001', 'BCFR-T003'])
    expect(result.customers).toEqual([
      { slug: 'acme fixture co', label: 'Acme Fixture Co', count: 2 },
      { slug: 'beta fixture', label: 'Beta Fixture', count: 1 },
    ])
    expect(result.customers.some((row) => row.count === 2 && row.slug === 'beta fixture')).toBe(false)
  })

  it('returns Stage 2 rows plus index-missing when the index is absent', () => {
    const result = bucketWithCustomers({
      records: planted(),
      click: { kind: 'volume', defectRelease: 'Never' },
      index: null,
      preview,
    })
    expect(keysOf(result.rows)).toEqual(['BCFR-T001', 'BCFR-T003'])
    expect(result.customers).toEqual([])
    expect(result.reason).toBe('index-missing')
    expect(result.rows[0].summary).toBe('Summary for BCFR-T001')
  })

  it('joins empty preview fields when the preview is missing and leaves records untouched', () => {
    const records = planted()
    const result = bucketWithCustomers({
      records,
      click: { kind: 'volume', defectRelease: 'Never' },
      index,
    })
    expect(result.rows[0]).toMatchObject({
      key: 'BCFR-T001',
      summary: '',
      status: '',
      customers: [],
    })
    expect(records[0]).not.toHaveProperty('summary')
    expect(Object.keys(result.rows[0])).toEqual(PREVIEW_ROW_KEYS)
  })

  it('attaches an absolute jiraUrl from jiraBrowseBase', () => {
    const result = bucketWithCustomers({
      records: planted(),
      click: { kind: 'volume', defectRelease: 'Never' },
      index,
      jiraBrowseBase: 'https://strategyagile.atlassian.net',
    })
    expect(result.rows[0].jiraUrl).toBe('https://strategyagile.atlassian.net/browse/BCFR-T001')
  })

  it('returns no rows for a customer-bar click when the index is missing', () => {
    const result = bucketWithCustomers({
      records: planted(),
      click: { kind: 'rank', overlay: 'customer', slug: 'acme fixture co' },
      index: null,
    })
    expect(result).toEqual({
      rows: [],
      customers: [],
      reason: 'index-missing',
    })
  })

  it('forbids strip as a roster', () => {
    expect(bucketWithCustomers({
      records: planted(),
      click: { kind: 'strip' },
      index,
    })).toEqual({
      forbidden: 'strip',
      rows: [],
      customers: [],
    })
  })
})
