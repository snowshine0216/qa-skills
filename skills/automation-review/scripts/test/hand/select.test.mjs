import { describe, expect, it } from 'vitest'
import { publicSelection, selectHandChecks } from '../../lib/hand/select.mjs'
import { qaItem, unresolvedAccount } from './fixtures.mjs'

const RUN = 'synth:2026-11-18'
const OLD = 'synth:2026-11-15'
const OLDER = 'synth:2026-11-12'
const idsOf = (groups) => groups.map((g) => g.caseId)
const URL_WARNING = 'unresolved openUrl: need reportConstants.thresholdReport GUID'

describe('selectHandChecks: one per cluster', () => {
  it('checks one representative per cluster (the first resolved caseId); the others are its siblings', () => {
    const a = qaItem({ tcId: 'TC1001_02' })
    const b = qaItem({ tcId: 'TC1001_01', openUrl: false })
    const c = qaItem({ tcId: 'TC1001_03' })
    const out = selectHandChecks({ current: [a, b, c], earlier: [], maxCases: 6 })
    expect(idsOf(out.selected)).toEqual([a.kase.caseId])
    expect(out.selected[0].siblings.map((s) => s.caseId)).toEqual([b.kase.caseId, c.kase.caseId])
    expect(out.selected[0]).toMatchObject({ origin: 'run', tcId: 'TC1001_02', runId: RUN, reviewDate: '2026-11-18' })
    expect(out.blocked).toEqual([])
  })

  it('separates clusters', () => {
    const a = qaItem({ tcId: 'TC1001_01' })
    const b = qaItem({ tcId: 'TC2002', cluster: 'Other_WDIO#3:bbbb2222' })
    expect(idsOf(selectHandChecks({ current: [b, a], earlier: [], maxCases: 6 }).selected)).toEqual([a.kase.caseId, b.kase.caseId])
  })
})

describe('selectHandChecks: order and cap', () => {
  const current = [qaItem({ tcId: 'TC1001_01' }), qaItem({ tcId: 'TC2002', cluster: 'Other_WDIO#3:bbbb2222' })]
  const earlier = [
    qaItem({ tcId: 'TC3003', runId: OLD, cluster: 'Old_WDIO#1:cccc3333' }),
    qaItem({ tcId: 'TC4004', runId: OLDER, cluster: 'Older_WDIO#1:dddd4444' }),
  ]

  it('puts new failures first, then the oldest open call', () => {
    const out = selectHandChecks({ current, earlier, maxCases: 6 })
    expect(out.selected.map((g) => [g.tcId, g.origin])).toEqual([['TC1001_01', 'run'], ['TC2002', 'run'], ['TC4004', 'earlier'], ['TC3003', 'earlier']])
    expect(out.deferred).toEqual([])
  })

  it('caps at maxCases; the rest are deferred with the reason cap', () => {
    const out = selectHandChecks({ current, earlier, maxCases: 3 })
    expect(out.selected.map((g) => g.tcId)).toEqual(['TC1001_01', 'TC2002', 'TC4004'])
    expect(out.deferred.map((g) => [g.tcId, g.reason])).toEqual([['TC3003', 'cap']])
  })

  it('an earlier open call on a TC this run checks is a sibling of this run\'s check, not a second check', () => {
    const again = qaItem({ tcId: 'TC1001_01', runId: OLD })
    const out = selectHandChecks({ current, earlier: [again], maxCases: 6 })
    expect(out.selected.map((g) => g.tcId)).toEqual(['TC1001_01', 'TC2002'])
    expect(out.selected[0].siblings.map((s) => s.caseId)).toEqual([again.kase.caseId])
  })
})

describe('selectHandChecks: an unresolved open URL warns and goes ahead (owner decision B)', () => {
  it('dispatches a cluster whose cases lack the open URL, with a warning; it competes for the cap like the others', () => {
    const url = qaItem({ tcId: 'TC1001_01', openUrl: false })
    const fine = qaItem({ tcId: 'TC5005', cluster: 'Fine_WDIO#2:eeee5555' })
    const out = selectHandChecks({ current: [fine, url], earlier: [], maxCases: 1 })
    expect(out.blocked).toEqual([])
    expect(idsOf(out.selected)).toEqual([url.kase.caseId])
    expect(out.selected[0]).toMatchObject({ unresolved: [{ field: 'openUrl', missing: 'need reportConstants.thresholdReport GUID' }], warnings: [URL_WARNING] })
    expect(out.deferred.map((g) => [g.tcId, g.reason])).toEqual([['TC5005', 'cap']])
  })

  it('a resolved check carries no warning', () => {
    const out = selectHandChecks({ current: [qaItem()], earlier: [], maxCases: 6 })
    expect(out.selected[0]).toMatchObject({ unresolved: [], warnings: [] })
  })

  it('prefers a fully resolved representative, then one with the account resolved', () => {
    const url = qaItem({ tcId: 'TC1001_01', openUrl: false })
    const account = unresolvedAccount({ tcId: 'TC1001_02' })
    const out = selectHandChecks({ current: [account, url], earlier: [], maxCases: 6 })
    expect(idsOf(out.selected)).toEqual([url.kase.caseId])
    expect(out.selected[0].siblings.map((s) => s.caseId)).toEqual([account.kase.caseId])
  })
})

describe('selectHandChecks: an unresolved account is BLOCKED at once', () => {
  it('blocks a cluster whose every case lacks the account, outside the cap, also when the open URL is unresolved too', () => {
    const account = unresolvedAccount({ tcId: 'TC2002', cluster: 'Other_WDIO#3:bbbb2222' })
    const both = unresolvedAccount({ tcId: 'TC3003', cluster: 'Both_WDIO#4:cccc3333', openUrl: false })
    const fine = qaItem({ tcId: 'TC5005', cluster: 'Fine_WDIO#2:eeee5555' })
    const out = selectHandChecks({ current: [account, both, fine], earlier: [], maxCases: 1 })
    expect(out.blocked.map((g) => [g.tcId, g.verdict])).toEqual([['TC2002', 'BLOCKED (unresolved account)'], ['TC3003', 'BLOCKED (unresolved account)']])
    expect(idsOf(out.selected)).toEqual([fine.kase.caseId])
    expect(out.deferred).toEqual([])
  })
})

describe('publicSelection', () => {
  it('keeps ids, origin, siblings, verdicts and reasons; never a case or a password', () => {
    const out = selectHandChecks({ current: [qaItem({ tcId: 'TC1001_01' }), qaItem({ tcId: 'TC1001_02' }), unresolvedAccount({ tcId: 'TC2002', cluster: 'B#1:bbbb2222' }), qaItem({ tcId: 'TC3003', cluster: 'C#1:cccc3333', openUrl: false })], earlier: [], maxCases: 6 })
    const pub = publicSelection(out)
    expect(pub.selected[0]).toEqual({ caseId: `${RUN}:wdio-jenkins:Cluster_WDIO:TC1001_01`, tcId: 'TC1001_01', slug: expect.any(String), origin: 'run', siblings: [`${RUN}:wdio-jenkins:Cluster_WDIO:TC1001_02`] })
    expect(pub.selected[1]).toEqual({ caseId: `${RUN}:wdio-jenkins:Cluster_WDIO:TC3003`, tcId: 'TC3003', slug: expect.any(String), origin: 'run', siblings: [], unresolved: ['openUrl'], warnings: [URL_WARNING] })
    expect(pub.blocked[0]).toMatchObject({ tcId: 'TC2002', verdict: 'BLOCKED (unresolved account)' })
    expect(JSON.stringify(pub)).not.toContain('Sup3r-Secret-pw')
  })
})
