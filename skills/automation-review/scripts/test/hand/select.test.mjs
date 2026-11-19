import { describe, expect, it } from 'vitest'
import { publicSelection, selectHandChecks, unresolvedField } from '../../lib/hand/select.mjs'
import { qaItem, unresolvedAccount } from './fixtures.mjs'

const RUN = 'synth:2026-11-18'
const OLD = 'synth:2026-11-15'
const OLDER = 'synth:2026-11-12'
const idsOf = (groups) => groups.map((g) => g.caseId)

describe('unresolvedField', () => {
  it('names the open URL first, then the account (user or password), else null', () => {
    expect(unresolvedField(qaItem().kase)).toBeNull()
    expect(unresolvedField(qaItem({ openUrl: false }).kase)).toBe('openUrl')
    expect(unresolvedField(unresolvedAccount().kase)).toBe('account')
    const noPw = qaItem().kase
    expect(unresolvedField({ ...noPw, account: { ...noPw.account, password: { unresolved: 'no password', secret: true } } })).toBe('account')
  })
})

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

describe('selectHandChecks: unresolved packets are BLOCKED at once', () => {
  it('blocks a cluster whose every case lacks the open URL or the account, outside the cap', () => {
    const url = qaItem({ tcId: 'TC1001_01', openUrl: false })
    const account = unresolvedAccount({ tcId: 'TC2002', cluster: 'Other_WDIO#3:bbbb2222' })
    const fine = qaItem({ tcId: 'TC5005', cluster: 'Fine_WDIO#2:eeee5555' })
    const out = selectHandChecks({ current: [url, account, fine], earlier: [], maxCases: 1 })
    expect(out.blocked.map((g) => [g.tcId, g.verdict])).toEqual([['TC1001_01', 'BLOCKED (unresolved openUrl)'], ['TC2002', 'BLOCKED (unresolved account)']])
    expect(idsOf(out.selected)).toEqual([fine.kase.caseId])
    expect(out.deferred).toEqual([])
  })
})

describe('publicSelection', () => {
  it('keeps ids, origin, siblings, verdicts and reasons; never a case or a password', () => {
    const out = selectHandChecks({ current: [qaItem({ tcId: 'TC1001_01' }), qaItem({ tcId: 'TC1001_02' }), qaItem({ tcId: 'TC2002', cluster: 'B#1:bbbb2222', openUrl: false })], earlier: [], maxCases: 6 })
    const pub = publicSelection(out)
    expect(pub.selected).toEqual([{ caseId: `${RUN}:wdio-jenkins:Cluster_WDIO:TC1001_01`, tcId: 'TC1001_01', slug: expect.any(String), origin: 'run', siblings: [`${RUN}:wdio-jenkins:Cluster_WDIO:TC1001_02`] }])
    expect(pub.blocked[0]).toMatchObject({ tcId: 'TC2002', verdict: 'BLOCKED (unresolved openUrl)' })
    expect(JSON.stringify(pub)).not.toContain('Sup3r-Secret-pw')
  })
})
