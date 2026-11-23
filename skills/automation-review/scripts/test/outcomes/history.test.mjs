import { describe, it, expect } from 'vitest'
import { historyFor } from '../../lib/outcomes/history.mjs'

const KEY = 'wdio-jenkins:Menubar:TC85654'
const run = (date, cls, over = {}) => ({
  runId: `reporteditor:${date}`, reviewDate: date,
  calls: [{ caseId: `reporteditor:${date}:${KEY}`, runId: `reporteditor:${date}`, reviewDate: date, class: cls, knownRef: null, decidedBy: 'llm:c', ...over }],
})
const idOf = (date) => `reporteditor:${date}:${KEY}`
const outcome = (event, value, over = {}) => ({
  apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: KEY, settles: null, event, value, observedAt: '2026-11-19T05:00:00Z', source: { kind: 't', ref: 't' }, ...over,
})

describe('historyFor(caseKey, { runs, outcomes, asOf }) (pure)', () => {
  it('the last 5 calls, latest first, each with class, hand verdict and clearance', () => {
    const runs = ['2026-11-18', '2026-11-17', '2026-11-16', '2026-11-15', '2026-11-14', '2026-11-13'].map((d) => run(d, 'POSSIBLE PROD'))
    const outcomes = [
      outcome('hand-verdict', { verdict: 'FAIL SCRIPT', when: '2026-11-17', jira: null }, { settles: idOf('2026-11-17') }),
      outcome('clearance', { call: idOf('2026-11-18'), attribution: 'test-changed-only', passRun: 'reporteditor:2026-11-19' }, { settles: idOf('2026-11-18') }),
    ]
    const h = historyFor(KEY, { runs, outcomes, asOf: '2026-11-19' })
    expect(h.calls.map((c) => c.reviewDate)).toEqual(['2026-11-18', '2026-11-17', '2026-11-16', '2026-11-15', '2026-11-14'])
    expect(h.calls[0]).toEqual({
      caseId: idOf('2026-11-18'), runId: 'reporteditor:2026-11-18', reviewDate: '2026-11-18', class: 'POSSIBLE PROD', knownRef: null, decidedBy: 'llm:c',
      hand: null, jira: null,
      clearance: { attribution: 'test-changed-only', passRun: 'reporteditor:2026-11-19', observedAt: '2026-11-19T05:00:00Z', settles: 'false-prod-call' },
    })
    expect(h.calls[1].hand).toEqual({ verdict: 'FAIL SCRIPT', when: '2026-11-17', jira: null })
    expect(h.calls[1].clearance).toBeNull()
  })

  it('a jira-linked Outcome names its key on the call it settles (the latest one wins; R-DUP reads it)', () => {
    const runs = [run('2026-11-18', 'POSSIBLE PROD'), run('2026-11-17', 'POSSIBLE PROD')]
    const linked = (jira, at) => outcome('jira-linked', { jira, url: `https://jira.test/browse/${jira}`, mode: 'filed' }, { settles: idOf('2026-11-17'), observedAt: at })
    const h = historyFor(KEY, { runs, outcomes: [linked('BCIN-1', '2026-11-17T09:00:00Z'), linked('BCIN-2', '2026-11-18T09:00:00Z')], asOf: '2026-11-19' })
    expect(h.calls.map((c) => c.jira)).toEqual([null, 'BCIN-2'])
  })

  it('open calls: unsettled judged calls of the TC within 30 days (a clearance or a conclusive hand verdict settles)', () => {
    const runs = [run('2026-11-18', 'SCRIPT'), run('2026-11-17', 'POSSIBLE PROD'), run('2026-11-16', 'KNOWN'), run('2026-10-10', 'SCRIPT')]
    const outcomes = [outcome('hand-verdict', { verdict: 'PASS', when: '2026-11-17' })]
    expect(historyFor(KEY, { runs, outcomes, asOf: '2026-11-19' }).openCalls).toEqual([idOf('2026-11-18')])
  })

  it('suspended calls: an IMAGE or ENV call with a test-changed-only clearance is neither open nor settled', () => {
    const runs = [run('2026-11-18', 'IMAGE'), run('2026-11-17', 'ENV'), run('2026-11-16', 'IMAGE')]
    const outcomes = ['2026-11-18', '2026-11-17'].map((d) => outcome('clearance', { call: idOf(d), attribution: 'test-changed-only', passRun: 'reporteditor:2026-11-19' }, { settles: idOf(d) }))
    const h = historyFor(KEY, { runs, outcomes, asOf: '2026-11-19' })
    expect(h.openCalls).toEqual([idOf('2026-11-16')])
    expect(h.suspendedCalls).toEqual([idOf('2026-11-17'), idOf('2026-11-18')])
    expect(h.calls[0].clearance.settles).toBeNull()
  })

  it('an unnamed hand verdict attaches to the latest call on or before it', () => {
    const runs = [run('2026-11-18', 'SCRIPT'), run('2026-11-16', 'SCRIPT')]
    const h = historyFor(KEY, { runs, outcomes: [outcome('hand-verdict', { verdict: 'PASS', when: '2026-11-17' })], asOf: '2026-11-19' })
    expect(h.calls.map((c) => c.hand?.verdict ?? null)).toEqual([null, 'PASS'])
  })

  it('the latest owner-confirmed decision, if any', () => {
    const runs = [run('2026-11-18', 'SCRIPT'), run('2026-11-17', 'KNOWN', { decidedBy: 'owner', knownRef: 'BCIN-1' }), run('2026-11-12', 'SCRIPT', { decidedBy: 'owner' })]
    expect(historyFor(KEY, { runs, outcomes: [], asOf: '2026-11-19' }).ownerDecision).toEqual({ caseId: idOf('2026-11-17'), reviewDate: '2026-11-17', class: 'KNOWN', knownRef: 'BCIN-1' })
    expect(historyFor(KEY, { runs: [run('2026-11-18', 'SCRIPT')], outcomes: [], asOf: '2026-11-19' }).ownerDecision).toBeNull()
  })

  it('other TCs and later runs are not part of the history', () => {
    const other = { runId: 'reporteditor:2026-11-18', reviewDate: '2026-11-18', calls: [{ caseId: 'reporteditor:2026-11-18:wdio-jenkins:Menubar:TC1', class: 'SCRIPT' }] }
    const h = historyFor(KEY, { runs: [run('2026-11-20', 'SCRIPT'), other], outcomes: [], asOf: '2026-11-19' })
    expect(h).toEqual({ calls: [], ownerDecision: null, openCalls: [], suspendedCalls: [] })
  })
})
