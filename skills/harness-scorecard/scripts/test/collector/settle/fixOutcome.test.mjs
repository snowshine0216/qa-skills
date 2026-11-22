import { describe, expect, it } from 'vitest'
import { settleFixOutcomes } from '../../../lib/collector/settle/fixOutcome.mjs'

const AS_OF = '2026-11-30'
const fix = (tc, date, facts = {}) => ({ id: `fix:direct:${tc}:${date}`, lane: 'fix', date, facts: { origin: 'direct', tc, pr: null, prs: [], disposition: null, outcome: 'open', ...facts } })
const fail = (tc, date) => ({ id: `pipeline-tc:${date}:J:${tc}`, lane: 'pipeline-tc', date, facts: { tc } })
const pr = (n, extra = {}) => ({ repo: 'mstr-kiai/web-dossier', number: n, state: 'MERGED', createdAt: '2026-10-02T00:00:00Z', mergedAt: '2026-10-03T00:00:00Z', closedAt: '2026-10-03T00:00:00Z', reverted: false, tcs: [], ...extra })
const prMap = (...prs) => new Map(prs.map((p) => [`${p.repo}#${p.number}`, p]))
const outcome = (rows, prs = new Map()) => settleFixOutcomes(rows, prs, AS_OF).filter((r) => r.lane === 'fix').map((r) => r.facts.outcome)
const WD = 'mstr-kiai/web-dossier'

describe('settleFixOutcomes', () => {
  it('no PR: abandoned when the run stopped without code, else open while recent', () => {
    expect(outcome([fix('A', '2026-11-20', { disposition: 'no-code' }), fix('B', '2026-11-20')])).toEqual(['abandoned', 'open'])
  })

  it('no PR and no activity for 14 days: abandoned (owner 2026-11-15); the latest attempt counts as activity', () => {
    const rows = [
      fix('A', '2026-11-16'), // 14 days before AS_OF → stalled
      fix('B', '2026-11-17'), // 13 days → still open
      fix('C', '2026-10-01', { attempts: ['2026-10-01', '2026-11-20'] }), // recent attempt → open
    ]
    const settled = settleFixOutcomes(rows, new Map(), AS_OF)
    expect(settled.map((r) => r.facts.outcome)).toEqual(['abandoned', 'open', 'open'])
    expect(settled[0].facts.stalled).toBe(true)
  })

  it('open PR is open; closed unmerged is abandoned', () => {
    const prs = prMap(pr(1, { state: 'OPEN', mergedAt: null, closedAt: null }), pr(2, { state: 'CLOSED', mergedAt: null }))
    expect(outcome([fix('A', '2026-10-01', { pr: `${WD}#1` }), fix('B', '2026-10-01', { pr: `${WD}#2` })], prs)).toEqual(['open', 'abandoned'])
  })

  it('merged 14+ days ago with no later failure is green; merged < 14 days ago is pending-window', () => {
    const prs = prMap(pr(1), pr(2, { mergedAt: '2026-11-25T00:00:00Z' }))
    expect(outcome([fix('A', '2026-10-01', { pr: `${WD}#1` }), fix('B', '2026-11-24', { pr: `${WD}#2` })], prs)).toEqual(['green', 'pending-window'])
  })

  it('a failure of the TC within 14 days after merge is refailed; one after 14 days is not', () => {
    const prs = prMap(pr(1))
    expect(outcome([fix('A', '2026-10-01', { pr: `${WD}#1` }), fail('A', '2026-10-06')], prs)).toEqual(['refailed'])
    expect(outcome([fix('A', '2026-10-01', { pr: `${WD}#1` }), fail('A', '2026-10-20')], prs)).toEqual(['green'])
  })

  it('a failure automation-review saw (an areview pipeline row) re-fails a fix like a Grok one (T20)', () => {
    const prs = prMap(pr(1))
    const areviewFail = { id: 'pipeline-tc:areview:afternoon:2026-10-06:J:A', lane: 'pipeline-tc', date: '2026-10-06', facts: { origin: 'areview', tc: 'A' } }
    expect(outcome([fix('A', '2026-10-01', { pr: `${WD}#1` }), areviewFail], prs)).toEqual(['refailed'])
  })

  it('a reverted PR is refailed', () => {
    expect(outcome([fix('A', '2026-10-01', { pr: `${WD}#1` })], prMap(pr(1, { reverted: true })))).toEqual(['refailed'])
  })

  it('owner rule: the same TC fixed again within 14 days means the earlier fix failed', () => {
    const prs = prMap(pr(1), pr(2, { mergedAt: '2026-10-12T00:00:00Z' }))
    const rows = [fix('A', '2026-10-01', { pr: `${WD}#1` }), fix('A', '2026-10-10', { pr: `${WD}#2` })]
    expect(outcome(rows, prs)).toEqual(['refailed', 'green'])
  })

  it('owner rule: two merged PRs in one episode means the fix failed', () => {
    const prs = prMap(pr(1), pr(2, { mergedAt: '2026-10-08T00:00:00Z' }))
    expect(outcome([fix('A', '2026-10-01', { pr: `${WD}#2`, prs: [`${WD}#1`, `${WD}#2`] })], prs)).toEqual(['refailed'])
  })

  it('a row with no PR id takes a PR whose TCs name it, opened within 30 days of the episode start', () => {
    const prs = prMap(pr(5, { tcs: ['A'], createdAt: '2026-10-05T00:00:00Z' }), pr(6, { tcs: ['A'], createdAt: '2026-12-20T00:00:00Z' }))
    const [row] = settleFixOutcomes([fix('A', '2026-10-01')], prs, AS_OF)
    expect(row.facts).toMatchObject({ pr: `${WD}#5`, prJoinedBy: 'tc', outcome: 'green' })
  })

  it('the TC join passes over a PR another fix row claimed and takes the next one', () => {
    const prs = prMap(pr(5, { tcs: ['A'], createdAt: '2026-10-05T00:00:00Z' }), pr(6, { tcs: ['A'], createdAt: '2026-10-06T00:00:00Z' }))
    const other = { ...fix('A', '2026-09-20', { pr: `${WD}#5`, prs: [`${WD}#5`] }), id: 'fix:direct:A:other' }
    const settled = settleFixOutcomes([other, fix('A', '2026-10-01')], prs, AS_OF)
    expect(settled[1].facts).toMatchObject({ pr: `${WD}#6`, prJoinedBy: 'tc' })
  })

  it('the TC join takes no PR when the only one naming the TC is another fix row\'s', () => {
    const prs = prMap(pr(5, { tcs: ['A'], createdAt: '2026-10-05T00:00:00Z' }))
    const other = { ...fix('A', '2026-09-20', { pr: `${WD}#5`, prs: [`${WD}#5`] }), id: 'fix:direct:A:other' }
    const settled = settleFixOutcomes([other, fix('A', '2026-10-01')], prs, AS_OF)
    expect(settled[1].facts.pr).toBeNull()
    expect(settled[1].facts.prJoinedBy).toBeUndefined()
  })

  it('the PR diff\'s risky flags join the fix row; approval from the ai-qa block, else the row, else unknown', () => {
    const prs = prMap(pr(1, {
      risky: ['assertion_loosened', 'timeout_increased', 'test_skipped'],
      aiQa: { status: 'valid', risky: [{ flag: 'assertion_loosened', path: 'tests/a.js', approved: true }] },
    }))
    const [row] = settleFixOutcomes([fix('A', '2026-10-01', { pr: `${WD}#1`, risky: [{ flag: 'timeout_increased', approved: false }] })], prs, AS_OF)
    expect(row.facts.risky).toEqual([
      { flag: 'assertion_loosened', approved: true },
      { flag: 'test_skipped', approved: null },
      { flag: 'timeout_increased', approved: false },
    ])
  })

  it('a merged PR moves the step to merged (the fix-funnel invariant requires it); otherwise the step stays', () => {
    const prs = prMap(pr(1), pr(2, { state: 'OPEN', mergedAt: null }))
    const out = settleFixOutcomes([fix('A', '2026-10-01', { pr: `${WD}#1`, step: 'pr' }), fix('B', '2026-10-01', { pr: `${WD}#2`, step: 'pr' })], prs, AS_OF)
    expect(out.map((r) => r.facts.step)).toEqual(['merged', 'pr'])
  })

  it('records the PR facts it used: mergedAt and firstCiGreen', () => {
    const [row] = settleFixOutcomes([fix('A', '2026-10-01', { pr: `${WD}#1` })], prMap(pr(1, { firstCiGreen: true })), AS_OF)
    expect(row.facts).toMatchObject({ mergedAt: '2026-10-03', prState: 'MERGED' })
  })

  // automation-review fix endings (SPEC-verify-areview-cost §4.3, D7).
  describe('automation-review endings', () => {
    const ar = (tc, date, facts = {}) => ({ ...fix(tc, date, { origin: 'areview', ...facts }), id: `fix:areview:${tc}:${date}` })

    it('failed with no PR is abandoned at once (a failed fix)', () => {
      expect(outcome([ar('A', '2026-11-28', { disposition: 'failed' })])).toEqual(['abandoned'])
    })

    it('draft-pr follows its PR: merged and green 14 days is green, a closed draft is abandoned', () => {
      const prs = prMap(pr(1), pr(2, { state: 'CLOSED', mergedAt: null }))
      expect(outcome([ar('A', '2026-10-01', { disposition: 'draft-pr', pr: `${WD}#1` }), ar('B', '2026-10-01', { disposition: 'draft-pr', pr: `${WD}#2` })], prs)).toEqual(['green', 'abandoned'])
    })

    it('an unmerged draft PR with no activity for 14 days is abandoned; a recent one stays open', () => {
      const prs = prMap(pr(1, { state: 'OPEN', mergedAt: null, closedAt: null, createdAt: '2026-11-10T00:00:00Z' }), pr(2, { state: 'OPEN', mergedAt: null, closedAt: null, createdAt: '2026-11-20T00:00:00Z' }))
      const settled = settleFixOutcomes([ar('A', '2026-11-10', { disposition: 'draft-pr', pr: `${WD}#1` }), ar('B', '2026-11-20', { disposition: 'draft-pr', pr: `${WD}#2` })], prs, AS_OF)
      expect(settled.map((r) => r.facts.outcome)).toEqual(['abandoned', 'open'])
      expect(settled[0].facts.stalled).toBe(true)
    })

    // T15: a proposal-only ending is out of fix.success (D7), so it never turns abandoned with age.
    it('proposal-only keeps its outcome proposal-only, recent or 14+ days old, and is never marked stalled', () => {
      const settled = settleFixOutcomes([ar('A', '2026-10-01', { disposition: 'proposal-only' }), ar('B', '2026-11-28', { disposition: 'proposal-only' })], new Map(), AS_OF)
      expect(settled.map((r) => r.facts.outcome)).toEqual(['proposal-only', 'proposal-only'])
      expect(settled.map((r) => r.facts.stalled)).toEqual([undefined, undefined])
    })

    // D7: a proposal-only fix produced no code, so no PR naming its TC is its PR.
    it('proposal-only never joins a PR by TC: it stays proposal-only and its step is not merged', () => {
      const prs = prMap(pr(5, { tcs: ['A'], createdAt: '2026-10-05T00:00:00Z' }))
      const [row] = settleFixOutcomes([ar('A', '2026-10-01', { disposition: 'proposal-only', step: 'proposed' })], prs, AS_OF)
      expect(row.facts).toMatchObject({ pr: null, outcome: 'proposal-only', step: 'proposed' })
      expect(row.facts.prJoinedBy).toBeUndefined()
    })

    it('a direct fix with an open PR stays open however old (the draft rule is automation-review only)', () => {
      const prs = prMap(pr(1, { state: 'OPEN', mergedAt: null, closedAt: null }))
      expect(outcome([fix('A', '2026-10-01', { disposition: 'draft-pr', pr: `${WD}#1` })], prs)).toEqual(['open'])
    })
  })
})
