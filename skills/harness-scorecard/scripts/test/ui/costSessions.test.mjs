// The sessions behind a function's Spend (SPEC-unit-details §2.4): the same members as
// cost.total:<function>, each with its runs, model, cost and active time, or why it has none.
import { describe, expect, it } from 'vitest'
import { functionById } from '../../lib/metrics/functions.mjs'
import { costSessions } from '../../lib/ui/costSessions.mjs'

const source = { kind: 'usage-claude', ref: 'x', hash: null, readAt: '2026-11-18T00:00:00Z' }
const session = (id, runs, facts = {}, date = '2026-11-18') => ({
  id: `session-usage:claude:${id}`, lane: 'session-usage', date, project: null, view: null, job: null, model: null, source,
  facts: {
    runtime: 'claude', sessionId: id, status: 'reported', costUsd: 14.47, costSkipReason: null, primaryModel: 'claude-opus-5-5', activeMs: 3580870, timeSkipReason: null,
    runs: runs.map(([skill, runDir]) => ({ skill, runDir })), firstStartedAt: '2026-11-18T06:04:59.812Z', lastEndedAt: '2026-11-18T07:02:35.302Z',
    attribution: { class: 'shared-skill', rowIds: [], features: [] }, ...facts,
  },
})
const rtt = functionById('defect-verify')
const verifyRuns = [['defect-verify', 'defect-verify/BCED-8036/20261118T0604Z-claude'], ['defect-verify', 'defect-verify/BCVE-11686/20261118T0604Z-claude']]

describe('costSessions', () => {
  it('lists the function\'s sessions with runs, tickets, model, cost and active time', () => {
    const { members, shared } = costSessions(rtt, [session('df5ecbea', verifyRuns)], { filter: {} })
    expect(shared).toEqual([])
    expect(members).toEqual([{
      rowId: 'session-usage:claude:df5ecbea', runtime: 'claude', sessionId: 'df5ecbea', startedAt: '2026-11-18T06:04:59.812Z', endedAt: '2026-11-18T07:02:35.302Z',
      skills: ['defect-verify'], runs: ['defect-verify/BCED-8036/20261118T0604Z-claude', 'defect-verify/BCVE-11686/20261118T0604Z-claude'], keys: ['BCED-8036', 'BCVE-11686'],
      model: 'claude-opus-5-5', costUsd: 14.47, costSource: 'reported', activeMs: 3580870, costNote: null, timeNote: null,
    }])
  })
  it('a Claude session with no cost record yet says why in words', () => {
    const open = session('s2', verifyRuns, { status: 'not-covered', costUsd: null, costSkipReason: 'NO_USAGE', activeMs: null, timeSkipReason: 'NO_USAGE', primaryModel: null })
    const [m] = costSessions(rtt, [open], { filter: {} }).members
    expect([m.costUsd, m.costNote, m.timeNote]).toEqual([null,
      'no cost record yet: Claude Code writes it when the session ends; the next collect after that reads it',
      'no cost record yet: Claude Code writes it when the session ends; the next collect after that reads it'])
  })
  it('a session that also ran another function\'s skill is shared, not a member; before receipts and other functions are out', () => {
    const cross = session('s3', [verifyRuns[0], ['qa-test-run', 'qa-test-run/BCIN-1/runs/r1']])
    const old = session('s4', verifyRuns, {}, '2026-11-10')
    const other = session('s5', [['qa-test-plan', 'qa-test-plan/BCIN-1']])
    const out = costSessions(rtt, [cross, old, other], { filter: {} })
    expect(out.members).toEqual([])
    expect(out.shared.map((s) => s.sessionId)).toEqual(['s3'])
  })
  it('newest first', () => {
    const a = session('a', verifyRuns, { firstStartedAt: '2026-11-17T01:00:00.000Z' }, '2026-11-17')
    const b = session('b', verifyRuns)
    expect(costSessions(rtt, [a, b], { filter: {} }).members.map((s) => s.sessionId)).toEqual(['b', 'a'])
  })
  it('a session the run-cost rows split is a member with the part the Spend counts and the rest of session it leaves out', () => {
    const runDir = verifyRuns[0][1]
    const summary = { transcriptFound: true, restOfSession: { usd: 4, tokens: null }, shared: { usd: 0, runs: [] }, notRecorded: { usd: 0, runs: [] } }
    const runCost = {
      id: `run-cost:claude:s6:${runDir}`, lane: 'run-cost', date: '2026-11-18', source,
      facts: { skill: 'defect-verify', runDir, runKey: runDir, sessionId: 's6', totals: { usd: 6, usdSource: 'priced', wallMs: 9000, aiMs: 1000 }, session: summary },
    }
    const cross = session('s6', [verifyRuns[0], ['qa-test-run', 'qa-test-run/BCIN-1/runs/r1']], { costUsd: 10 })
    const out = costSessions(rtt, [cross, runCost], { filter: {} })
    expect(out.shared).toEqual([])
    expect(out.members).toEqual([expect.objectContaining({ sessionId: 's6', costUsd: 10, counted: { costUsd: 6, activeMs: 1000, outsideUsd: 4 } })])
  })
  it('a session whose run-cost parts do not reconcile is counted whole and marked unreconciled', () => {
    const runDir = verifyRuns[0][1]
    const summary = { transcriptFound: true, reconciled: false, restOfSession: { usd: 4, tokens: null }, shared: { usd: 0, runs: [] }, notRecorded: { usd: 0, runs: [] } }
    const runCost = {
      id: `run-cost:claude:s9:${runDir}`, lane: 'run-cost', date: '2026-11-18', source,
      facts: { skill: 'defect-verify', runDir, runKey: runDir, sessionId: 's9', totals: { usd: 6, usdSource: 'priced', wallMs: 1000 }, session: summary },
    }
    const out = costSessions(rtt, [session('s9', verifyRuns, { costUsd: 10 }), runCost], { filter: {} })
    expect(out.members).toEqual([expect.objectContaining({ sessionId: 's9', costUsd: 10, unreconciled: true })])
    expect(out.members[0].counted).toBeUndefined()
    expect(costSessions(rtt, [session('s1', verifyRuns)], { filter: {} }).members[0].unreconciled).toBeUndefined()
  })
  it('a priced session keeps the partial reported figure it replaced, so the page can say why it was priced', () => {
    const resumed = session('s7', verifyRuns, { status: 'priced', costSource: 'priced', costUsd: 9.5, reportedPartialUsd: 3.1, rateAsOf: '2026-08-26' })
    const noState = session('s8', verifyRuns, { status: 'priced', costSource: 'priced', costUsd: 2 })
    const out = costSessions(rtt, [resumed, noState], { filter: {} }).members
    expect(out.map((m) => [m.sessionId, m.costSource, m.costUsd, m.reportedPartialUsd, m.rateAsOf])).toEqual([['s7', 'priced', 9.5, 3.1, '2026-08-26'], ['s8', 'priced', 2, undefined, null]])
  })
})
