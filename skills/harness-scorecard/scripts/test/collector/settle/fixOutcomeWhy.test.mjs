// Settle records why a fix missed or is pending (SPEC-areview-metric-fixes ask 5): facts.outcomeWhy =
// { code, date } next to the outcome, and the PR's opened day next to its merged day.
import { describe, expect, it } from 'vitest'
import { settleFixOutcomes } from '../../../lib/collector/settle/fixOutcome.mjs'

const AS_OF = '2026-11-30'
const WD = 'mstr-kiai/web-dossier'
const fix = (tc, date, facts = {}) => ({ id: `fix:direct:${tc}:${date}`, lane: 'fix', date, facts: { origin: 'direct', tc, pr: null, prs: [], disposition: null, outcome: 'open', ...facts } })
const ar = (tc, date, facts = {}) => ({ ...fix(tc, date, { origin: 'areview', ...facts }), id: `fix:areview:${tc}:${date}` })
const fail = (tc, date) => ({ id: `pipeline-tc:${date}:J:${tc}`, lane: 'pipeline-tc', date, facts: { tc } })
const pr = (n, extra = {}) => ({ repo: WD, number: n, state: 'MERGED', createdAt: '2026-10-02T09:00:00Z', mergedAt: '2026-10-03T10:00:00Z', closedAt: '2026-10-03T10:00:00Z', reverted: false, tcs: [], ...extra })
const prMap = (...prs) => new Map(prs.map((p) => [`${p.repo}#${p.number}`, p]))
const settled = (rows, prs = new Map()) => settleFixOutcomes(rows, prs, AS_OF).filter((r) => r.lane === 'fix').map((r) => r.facts)
const whys = (rows, prs) => settled(rows, prs).map((f) => f.outcomeWhy ?? null)

describe('settleFixOutcomes: PR days', () => {
  it('records prOpenedAt (the PR created day) next to mergedAt', () => {
    const [f] = settled([fix('A', '2026-10-01', { pr: `${WD}#1` })], prMap(pr(1)))
    expect(f).toMatchObject({ prOpenedAt: '2026-10-02', mergedAt: '2026-10-03' })
  })
  it('adds no prOpenedAt when no PR is known', () => {
    const [f] = settled([fix('A', '2026-11-20')])
    expect(f.prOpenedAt).toBeUndefined()
  })
})

describe('settleFixOutcomes: outcomeWhy for a merged fix', () => {
  it('failed-again carries the first TC failure within 14 days after the merge', () => {
    const rows = [fix('A', '2026-10-01', { pr: `${WD}#1` }), fail('A', '2026-10-09'), fail('A', '2026-10-06'), fail('A', '2026-10-30')]
    expect(whys(rows, prMap(pr(1)))).toEqual([{ code: 'failed-again', date: '2026-10-06' }])
  })
  it('repeat-fix carries the day of the later fix row', () => {
    const prs = prMap(pr(1), pr(2, { mergedAt: '2026-10-12T00:00:00Z' }))
    const rows = [fix('A', '2026-10-01', { pr: `${WD}#1` }), fix('A', '2026-10-10', { pr: `${WD}#2` })]
    expect(whys(rows, prs)[0]).toEqual({ code: 'repeat-fix', date: '2026-10-10' })
  })
  it('reverted and second-pr', () => {
    expect(whys([fix('A', '2026-10-01', { pr: `${WD}#1` })], prMap(pr(1, { reverted: true })))[0]).toMatchObject({ code: 'reverted' })
    const prs = prMap(pr(1), pr(2, { mergedAt: '2026-10-08T00:00:00Z' }))
    expect(whys([fix('A', '2026-10-01', { pr: `${WD}#2`, prs: [`${WD}#1`, `${WD}#2`] })], prs)[0]).toMatchObject({ code: 'second-pr' })
  })
  it('merged-window carries the window end (merge + 14 days); green carries no why', () => {
    const prs = prMap(pr(1), pr(2, { mergedAt: '2026-11-25T00:00:00Z' }))
    expect(whys([fix('A', '2026-10-01', { pr: `${WD}#1` }), fix('B', '2026-11-24', { pr: `${WD}#2` })], prs))
      .toEqual([null, { code: 'merged-window', date: '2026-12-09' }])
  })
})

describe('settleFixOutcomes: outcomeWhy for an abandoned or open fix', () => {
  it('closed-unmerged for a closed PR', () => {
    const prs = prMap(pr(2, { state: 'CLOSED', mergedAt: null, closedAt: '2026-10-05T00:00:00Z' }))
    expect(whys([fix('A', '2026-10-01', { pr: `${WD}#2` })], prs)[0]).toMatchObject({ code: 'closed-unmerged' })
  })
  it('stopped-without-code for a run that stopped with no code, or an automation-review failed fix', () => {
    expect(whys([fix('A', '2026-11-20', { disposition: 'no-code' }), ar('B', '2026-11-28', { disposition: 'failed' })]).map((w) => w.code))
      .toEqual(['stopped-without-code', 'stopped-without-code'])
  })
  it('stalled carries the last activity (episode day or latest attempt)', () => {
    expect(whys([fix('A', '2026-10-01', { attempts: ['2026-10-01', '2026-10-20'] })])).toEqual([{ code: 'stalled', date: '2026-10-20' }])
  })
  it('stalled for an idle draft PR counts the PR opened day as activity', () => {
    const prs = prMap(pr(1, { state: 'OPEN', mergedAt: null, closedAt: null, createdAt: '2026-11-10T00:00:00Z' }))
    expect(whys([ar('A', '2026-11-08', { disposition: 'draft-pr', pr: `${WD}#1` })], prs)).toEqual([{ code: 'stalled', date: '2026-11-10' }])
  })
  it('open carries the last activity, with or without a PR', () => {
    const prs = prMap(pr(1, { state: 'OPEN', mergedAt: null, closedAt: null, createdAt: '2026-11-22T00:00:00Z' }))
    expect(whys([fix('A', '2026-11-20'), fix('B', '2026-11-18', { pr: `${WD}#1` })], prs))
      .toEqual([{ code: 'open', date: '2026-11-20' }, { code: 'open', date: '2026-11-22' }])
  })
  it('proposal-only carries no why', () => {
    expect(whys([ar('A', '2026-10-01', { disposition: 'proposal-only' })])).toEqual([null])
  })
})
