// delivery-customer rows (SPEC-feature-delivery §5 customer.by-feature, T6): one customer search per release
// (Affected Customers set or ai-escaped, created on or after the release's earliest first In Progress, in the
// projects of its features). Pure parts here; the release read goes through the in-process fake Jira.
import { describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { customerJqls, customerRows } from '../../../lib/readers/delivery/customers.mjs'
import { createInvoker } from '../../../lib/readers/jira/client.mjs'
import { readRelease } from '../../../lib/readers/delivery/featuresRead.mjs'
import { defectWorld, fakeRun, fixture } from './fakeJira.mjs'

const READ_AT = '2026-11-24T08:00:00.000Z'
const feature = (key, firstInProgress) => ({ key, firstInProgress })

describe('customerJqls', () => {
  it('one search from the earliest first In Progress day over the features\' projects', () => {
    const out = customerJqls([feature('BCIN-6000', '2026-10-12T12:00:00.000Z'), feature('BCDA-1', '2026-10-11T23:00:00.000Z'), feature('BCIN-6001', null)])
    expect(out).toEqual({
      since: '2026-10-11', projects: ['BCDA', 'BCIN'],
      jqls: ['issuetype = Defect AND ("Affected Customers" is not EMPTY OR labels = ai-escaped) AND created >= "2026-10-11" AND project in (BCDA, BCIN) ORDER BY key ASC'],
    })
  })

  it('M2: never before the customer cutoff 2026-10-01 (SPEC §5), even when a feature started earlier', () => {
    const out = customerJqls([feature('BCIN-6000', '2026-10-01T12:00:00.000Z'), feature('BCDA-1', '2026-09-30T23:00:00.000Z')])
    expect(out.since).toBe('2026-10-01')
    expect(out.jqls[0]).toContain('created >= "2026-10-01"')
  })

  it('no feature has been In Progress yet: no search, and the reason says so', () => {
    expect(customerJqls([feature('BCIN-6001', null)])).toEqual({ since: null, projects: ['BCIN'], jqls: [], reason: 'NO_FEATURE_IN_PROGRESS' })
  })

  it('more than 50 projects are chunked; a malformed key never reaches JQL', () => {
    const many = Array.from({ length: 51 }, (_, i) => feature(`P${String(i).padStart(2, '0')}-1`, '2026-10-01T00:00:00.000Z'))
    expect(customerJqls([...many, feature('bad key', '2026-10-01T00:00:00.000Z')]).jqls).toHaveLength(2)
  })
})

describe('customerRows', () => {
  it('one row per key: the defect facts without feature or join, plus parent and linked keys; valid rows', () => {
    const { issues } = fixture('search-customers-26.12')
    const { rows, quarantine } = customerRows({ issues: [...issues, issues[1]], release: '26.12', readAt: READ_AT })
    expect(quarantine).toEqual([])
    expect(rows.map((r) => r.id)).toEqual(['delivery-customer:26.12:BCIN-6160', 'delivery-customer:26.12:BCIN-9001', 'delivery-customer:26.12:BCIN-9002', 'delivery-customer:26.12:BCIN-9003', 'delivery-customer:26.12:BCIN-9004'])
    const f = rows.find((r) => r.facts.key === 'BCIN-9001').facts
    expect(f).toMatchObject({ key: 'BCIN-9001', release: '26.12', regression: 'Yes', affectedCustomers: true, parent: 'BI-961', linkKeys: [] })
    expect(f).not.toHaveProperty('featureKey')
    expect(f).not.toHaveProperty('joinedBy')
    expect(rows.find((r) => r.facts.key === 'BCIN-9002').facts).toMatchObject({ labels: ['ai-escaped'], affectedCustomers: false, parent: null, linkKeys: ['BCIN-6101'] })
    expect(rows[0].source.kind).toBe('delivery-jira@26.12')
    rows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
  })
})

describe('readRelease: the customer search rides the release read', () => {
  it('emits delivery-customer rows next to the feature and defect rows, and notes the search', async () => {
    const calls = []
    const world = defectWorld({ customers: fixture('search-customers-26.12').issues })
    const client = createInvoker({ scriptPath: 'unused', run: fakeRun(world, calls) })
    const out = await readRelease(client.invoke, { release: '26.12', owners: ['5c6689ca27daf22edc5dc5be'], readAt: READ_AT, tested: new Set() })
    expect(out.rows.filter((r) => r.lane === 'delivery-customer')).toHaveLength(5)
    expect(out.receipt.status).toBe('ok')
    expect(out.notes.customers).toMatchObject({ since: '2026-10-01', projects: ['BCIN'], rows: 5 })
    expect(calls.filter((c) => c[0] === 'search' && c[1].includes('"Affected Customers"'))).toHaveLength(1)
  })
})
