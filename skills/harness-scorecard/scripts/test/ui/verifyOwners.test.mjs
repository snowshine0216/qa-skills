// Defect verify → coverage by QA owner (SPEC defect-verify-auto-mode B2, B3). Pure.
import { describe, expect, it } from 'vitest'
import { coverageByOwner, coverageScope } from '../../lib/ui/verifyOwners.mjs'

const source = { kind: 'jira-search', ref: 'jira:x', hash: null, readAt: '2026-11-18T00:00:00Z' }
const verify = (key, facts, date = '2026-11-12') => ({
  id: `verify:${key}`, lane: 'verify', date, project: key.split('-')[0], view: null, job: null, model: null, source,
  facts: { label: null, eligible: true, featureKeys: [], ...facts }, corrections: [], verdictOverride: null,
})
const ada = { accountId: 'acc-1', displayName: 'Ada Lovelace' }
const bob = { accountId: 'acc-2', displayName: 'Bob' }
const ROWS = [
  verify('BCIN-1', { label: 'pass', qaOwner: ada }),
  verify('BCIN-2', { qaOwner: ada }),
  verify('BCIN-3', { label: 'block', qaOwner: bob }),
  verify('BCIN-4', {}), // stored before the owner was kept
  verify('BCIN-5', { label: 'pass', eligible: false, qaOwner: ada }), // not eligible: not in coverage
  verify('BCIN-6', { qaOwner: bob }, '2026-09-01'), // outside the span
]
const FILTER = { from: '2026-11-01', to: '2026-11-30' }

describe('coverageByOwner', () => {
  it('one row per QA owner over the eligible defects in the filter, "no QA owner recorded" last', () => {
    expect(coverageByOwner(ROWS, { filter: FILTER })).toEqual([
      { owner: 'Ada Lovelace', accountId: 'acc-1', eligible: 2, verified: 1, coverage: 0.5, keys: ['BCIN-1', 'BCIN-2'], verifiedKeys: ['BCIN-1'] },
      { owner: 'Bob', accountId: 'acc-2', eligible: 1, verified: 1, coverage: 1, keys: ['BCIN-3'], verifiedKeys: ['BCIN-3'] },
      { owner: 'no QA owner recorded', accountId: null, eligible: 1, verified: 0, coverage: 0, keys: ['BCIN-4'], verifiedKeys: [] },
    ])
  })

  it('an owner with no display name reads by account id; no eligible defect → []', () => {
    expect(coverageByOwner([verify('BCIN-1', { qaOwner: { accountId: 'acc-9', displayName: null } })], { filter: {} })[0].owner).toBe('acc-9')
    expect(coverageByOwner([], { filter: {} })).toEqual([])
  })
})

describe('coverageScope', () => {
  const jira = (ownerScope) => ({ sourceId: 'jira', status: 'ok', ownerScope })

  it('the latest jira receipt names the scope the eligible population was read for', () => {
    expect(coverageScope([jira({ kind: 'you', name: null, owners: 0 }), jira({ kind: 'team', name: 'QA consumption team', owners: 13 })]))
      .toMatchObject({ kind: 'team', label: 'QA consumption team (13 owners)' })
    expect(coverageScope([jira({ kind: 'you', name: null, owners: 0 })])).toEqual({ kind: 'you', label: 'you only' })
  })

  it('a receipt written before the scope was recorded read only yours', () => {
    expect(coverageScope([{ sourceId: 'jira', status: 'ok' }])).toEqual({ kind: 'you', label: 'you only' })
    expect(coverageScope([])).toBe(null)
  })
})

describe('coverageScope: the team\'s QA owners (expandable scope)', () => {
  const jira = (ownerScope) => ({ sourceId: 'jira', status: 'ok', ownerScope })
  const scope = { kind: 'team', name: 'QA consumption team', owners: 3, accounts: ['acc-1', 'acc-2', 'acc-3'] }
  const rows = [
    { id: 'verify:BCIN-1', lane: 'verify', date: '2026-11-01', facts: { eligible: true, label: 'pass', qaOwner: { accountId: 'acc-1', displayName: 'Ada' } } },
    { id: 'verify:BCIN-2', lane: 'verify', date: '2026-11-01', facts: { eligible: true, label: null, qaOwner: { accountId: 'acc-2', displayName: 'Bob' } } },
  ]

  it('lists every roster owner by name with eligible and verified counts; an owner seen nowhere reads by id with 0', () => {
    expect(coverageScope([jira(scope)], rows).members).toEqual([
      { accountId: 'acc-1', owner: 'Ada', eligible: 1, verified: 1 },
      { accountId: 'acc-2', owner: 'Bob', eligible: 1, verified: 0 },
      { accountId: 'acc-3', owner: 'acc-3', eligible: 0, verified: 0 },
    ])
  })

  it('a receipt with no account list (older) has no members; you-only scope has none', () => {
    expect(coverageScope([jira({ kind: 'team', name: 'T', owners: 2 })], rows).members).toEqual([])
    expect(coverageScope([jira({ kind: 'you', name: null, owners: 0 })], rows).members).toBeUndefined()
  })
})
