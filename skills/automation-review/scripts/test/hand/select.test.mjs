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
    const out = selectHandChecks({ current: [a, b, c], earlier: [] })
    expect(idsOf(out.selected)).toEqual([a.kase.caseId])
    expect(out.selected[0].siblings.map((s) => s.caseId)).toEqual([b.kase.caseId, c.kase.caseId])
    expect(out.selected[0]).toMatchObject({ origin: 'run', tcId: 'TC1001_02', runId: RUN, reviewDate: '2026-11-18' })
    expect(out.blocked).toEqual([])
  })

  it('separates clusters', () => {
    const a = qaItem({ tcId: 'TC1001_01' })
    const b = qaItem({ tcId: 'TC2002', cluster: 'Other_WDIO#3:bbbb2222' })
    expect(idsOf(selectHandChecks({ current: [b, a], earlier: [] }).selected)).toEqual([a.kase.caseId, b.kase.caseId])
  })
})

describe('selectHandChecks: order, every runnable check (batches, not a cap: 2026-11-22)', () => {
  const current = [qaItem({ tcId: 'TC1001_01' }), qaItem({ tcId: 'TC2002', cluster: 'Other_WDIO#3:bbbb2222' })]
  const earlier = [
    qaItem({ tcId: 'TC3003', runId: OLD, cluster: 'Old_WDIO#1:cccc3333' }),
    qaItem({ tcId: 'TC4004', runId: OLDER, cluster: 'Older_WDIO#1:dddd4444' }),
  ]

  it('puts new failures first, then the oldest open call', () => {
    const out = selectHandChecks({ current, earlier })
    expect(out.selected.map((g) => [g.tcId, g.origin])).toEqual([['TC1001_01', 'run'], ['TC2002', 'run'], ['TC4004', 'earlier'], ['TC3003', 'earlier']])
  })

  it('selects every runnable check: nothing is deferred for a cap', () => {
    const many = Array.from({ length: 10 }, (_, i) => qaItem({ tcId: `TC90${i}`, cluster: `C${i}_WDIO#1:${String(i).repeat(8)}` }))
    const out = selectHandChecks({ current: many, earlier })
    expect(out.selected).toHaveLength(12)
    expect(out).not.toHaveProperty('deferred')
  })

  it('an earlier open call on a TC this run checks is a sibling of this run\'s check, not a second check', () => {
    const again = qaItem({ tcId: 'TC1001_01', runId: OLD })
    const out = selectHandChecks({ current, earlier: [again] })
    expect(out.selected.map((g) => g.tcId)).toEqual(['TC1001_01', 'TC2002'])
    expect(out.selected[0].siblings.map((s) => s.caseId)).toEqual([again.kase.caseId])
  })
})

describe('selectHandChecks: one check per TC across earlier runs (#1264)', () => {
  const SAME_DAY_2 = 'synth:2026-11-15-2'

  it('two earlier runs with an open call on the same TC: one check (the newest call), the older call its sibling', () => {
    const older = qaItem({ tcId: 'TC3003', runId: OLDER, cluster: 'Old_WDIO#1:cccc3333' })
    const newer = qaItem({ tcId: 'TC3003', runId: OLD, cluster: 'Old_WDIO#2:cccc4444' })
    const out = selectHandChecks({ current: [], earlier: [older, newer] })
    expect(idsOf(out.selected)).toEqual([newer.kase.caseId])
    expect(out.selected[0]).toMatchObject({ origin: 'earlier', runId: OLD })
    expect(out.selected[0].siblings.map((s) => s.caseId)).toEqual([older.kase.caseId])
  })

  it('on the same review date the later run (-2) is the newest call', () => {
    const first = qaItem({ tcId: 'TC3003', runId: OLD })
    const second = qaItem({ tcId: 'TC3003', runId: SAME_DAY_2 })
    const out = selectHandChecks({ current: [], earlier: [second, first] })
    expect(idsOf(out.selected)).toEqual([second.kase.caseId])
    expect(out.selected[0].siblings.map((s) => s.caseId)).toEqual([first.kase.caseId])
  })

  it('orders earlier checks by the group\'s oldest call, siblings included', () => {
    const tc3Old = qaItem({ tcId: 'TC3003', runId: 'synth:2026-11-10', cluster: 'A_WDIO#1:aaaa1111' })
    const tc3New = qaItem({ tcId: 'TC3003', runId: OLD, cluster: 'A_WDIO#1:aaaa1111' })
    const tc4 = qaItem({ tcId: 'TC4004', runId: OLDER, cluster: 'B_WDIO#1:bbbb1111' })
    const out = selectHandChecks({ current: [], earlier: [tc4, tc3New, tc3Old] })
    expect(idsOf(out.selected)).toEqual([tc3New.kase.caseId, tc4.kase.caseId])
  })

  it('a cluster of an earlier run keeps its other TCs as siblings next to a TC\'s older calls', () => {
    const a = qaItem({ tcId: 'TC1001_01', runId: OLD })
    const b = qaItem({ tcId: 'TC1001_02', runId: OLD })
    const bOlder = qaItem({ tcId: 'TC1001_02', runId: OLDER })
    const out = selectHandChecks({ current: [], earlier: [bOlder, b, a] })
    expect(idsOf(out.selected)).toEqual([a.kase.caseId])
    expect(out.selected[0].siblings.map((s) => s.caseId)).toEqual([b.kase.caseId, bOlder.kase.caseId])
  })

  it('mixed: earlier calls on a TC this run checks stay siblings of this run\'s check', () => {
    const now = qaItem({ tcId: 'TC1001_01' })
    const old = qaItem({ tcId: 'TC1001_01', runId: OLD })
    const older = qaItem({ tcId: 'TC1001_01', runId: OLDER })
    const out = selectHandChecks({ current: [now], earlier: [old, older] })
    expect(idsOf(out.selected)).toEqual([now.kase.caseId])
    expect(out.selected[0].siblings.map((s) => s.caseId)).toEqual([older.kase.caseId, old.kase.caseId])
  })
})

describe('selectHandChecks: an unresolved open URL warns and goes ahead (owner decision B)', () => {
  it('dispatches a cluster whose cases lack the open URL, with a warning, in the order of the others', () => {
    const url = qaItem({ tcId: 'TC1001_01', openUrl: false })
    const fine = qaItem({ tcId: 'TC5005', cluster: 'Fine_WDIO#2:eeee5555' })
    const out = selectHandChecks({ current: [fine, url], earlier: [] })
    expect(out.blocked).toEqual([])
    expect(idsOf(out.selected)).toEqual([url.kase.caseId, fine.kase.caseId])
    expect(out.selected[0]).toMatchObject({ unresolved: [{ field: 'openUrl', missing: 'need reportConstants.thresholdReport GUID' }], warnings: [URL_WARNING] })
  })

  it('a resolved check carries no warning', () => {
    const out = selectHandChecks({ current: [qaItem()], earlier: [] })
    expect(out.selected[0]).toMatchObject({ unresolved: [], warnings: [] })
  })

  it('prefers a fully resolved representative, then one with the account resolved', () => {
    const url = qaItem({ tcId: 'TC1001_01', openUrl: false })
    const account = unresolvedAccount({ tcId: 'TC1001_02' })
    const out = selectHandChecks({ current: [account, url], earlier: [] })
    expect(idsOf(out.selected)).toEqual([url.kase.caseId])
    expect(out.selected[0].siblings.map((s) => s.caseId)).toEqual([account.kase.caseId])
  })
})

describe('selectHandChecks: an unresolved account is BLOCKED at once', () => {
  it('blocks a cluster whose every case lacks the account, also when the open URL is unresolved too', () => {
    const account = unresolvedAccount({ tcId: 'TC2002', cluster: 'Other_WDIO#3:bbbb2222' })
    const both = unresolvedAccount({ tcId: 'TC3003', cluster: 'Both_WDIO#4:cccc3333', openUrl: false })
    const fine = qaItem({ tcId: 'TC5005', cluster: 'Fine_WDIO#2:eeee5555' })
    const out = selectHandChecks({ current: [account, both, fine], earlier: [] })
    expect(out.blocked.map((g) => [g.tcId, g.verdict])).toEqual([['TC2002', 'BLOCKED (unresolved account)'], ['TC3003', 'BLOCKED (unresolved account)']])
    expect(idsOf(out.selected)).toEqual([fine.kase.caseId])
  })
})

describe('publicSelection', () => {
  it('keeps ids, origin, siblings, verdicts and reasons; never a case or a password', () => {
    const out = selectHandChecks({ current: [qaItem({ tcId: 'TC1001_01' }), qaItem({ tcId: 'TC1001_02' }), unresolvedAccount({ tcId: 'TC2002', cluster: 'B#1:bbbb2222' }), qaItem({ tcId: 'TC3003', cluster: 'C#1:cccc3333', openUrl: false })], earlier: [] })
    const pub = publicSelection(out)
    expect(pub.selected[0]).toEqual({ caseId: `${RUN}:wdio-jenkins:Cluster_WDIO:TC1001_01`, tcId: 'TC1001_01', slug: expect.any(String), origin: 'run', siblings: [`${RUN}:wdio-jenkins:Cluster_WDIO:TC1001_02`] })
    expect(pub.selected[1]).toEqual({ caseId: `${RUN}:wdio-jenkins:Cluster_WDIO:TC3003`, tcId: 'TC3003', slug: expect.any(String), origin: 'run', siblings: [], unresolved: ['openUrl'], warnings: [URL_WARNING] })
    expect(pub.blocked[0]).toMatchObject({ tcId: 'TC2002', verdict: 'BLOCKED (unresolved account)' })
    expect(JSON.stringify(pub)).not.toContain('Sup3r-Secret-pw')
  })
})
