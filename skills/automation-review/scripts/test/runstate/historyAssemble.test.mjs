// assembleEntries (pure half of buildHistory): what R-DUP reads per earlier call.
import { describe, it, expect } from 'vitest'
import { assembleEntries, callsByKey, MAX_CALLS } from '../../lib/runstate/historyAssemble.mjs'
import { duplicateEval } from '../../lib/rules/duplicate.mjs'

const KEY = 'wdio-jenkins:Menubar:TC85654'
const RUN_A = 'reporteditor:2026-11-18'
const CALL_ID = `${RUN_A}:${KEY}`
const kase = { caseId: `reporteditor:2026-11-23:${KEY}`, caseKey: KEY, tcId: 'TC85654', job: 'Menubar' }
const call = { runId: RUN_A, caseId: CALL_ID, reviewDate: '2026-11-18', class: 'POSSIBLE PROD', knownRef: null, decidedBy: 'llm:x', signature: 'aaaa1111', build: 3, commit: null, libraryVersion: null, iServerVersion: null }
const hand = (over = {}) => ({ verdict: 'FAIL PRODUCT', when: '2026-11-19', class: 'PRODUCT', jira: null, knownRef: null, caseId: CALL_ID, runId: RUN_A, source: 'hand-file', ...over })
const assemble = ({ hands = [], views = {} } = {}) =>
  assembleEntries({ cases: [kase], calls: new Map([[KEY, [call]]]), hands: new Map([[KEY, hands]]), owner: [], answers: new Map(), views })[KEY]

describe('assembleEntries: the facts R-DUP needs on each earlier call', () => {
  it('a hand settlement carries the key the hand result names (jira, else registry ref), null without one', () => {
    expect(assemble({ hands: [hand({ jira: 'BCIN-9' })] }).calls[0].settlement).toEqual({ by: 'hand', verdict: 'FAIL PRODUCT', when: '2026-11-19', ref: RUN_A, knownRef: 'BCIN-9' })
    expect(assemble({ hands: [hand({ knownRef: 'K-0007' })] }).calls[0].settlement.knownRef).toBe('K-0007')
    expect(assemble({ hands: [hand()] }).calls[0].settlement.knownRef).toBeNull()
  })

  it('the call carries the Jira key of its jira-linked Outcome (from the history view), else null', () => {
    const views = { [KEY]: { calls: [{ caseId: CALL_ID, clearance: null, jira: 'BCIN-10526' }], openCalls: [], suspendedCalls: [], ownerDecision: null } }
    expect(assemble({ views }).calls[0].jira).toBe('BCIN-10526')
    expect(assemble().calls[0].jira).toBeNull()
  })

  it('an outcome-sourced hand record keeps `settles` (the call it names; its caseId is null)', () => {
    const person = hand({ verdict: 'BLOCKED (login)', caseId: null, runId: null, source: 'outcome', settles: CALL_ID })
    expect(assemble({ hands: [person] }).hand).toEqual([person])
  })
})

describe('callsByKey + assembleEntries: rules see every call in the duplicate window (review R-DUP 3)', () => {
  const DATES = ['2026-11-22', '2026-11-21', '2026-11-20', '2026-11-19', '2026-11-18', '2026-11-17', '2026-11-10']
  const callOn = (date, i) => ({
    ...call, runId: `reporteditor:${date}`, caseId: `reporteditor:${date}:${KEY}`, reviewDate: date,
    decidedBy: i < 5 ? (i % 2 === 0 ? 'rule:R-HAND' : 'rule:R-DUP') : 'llm:x',
  })
  const runs = DATES.map((date, i) => ({ runId: `reporteditor:${date}`, calls: [callOn(date, i)] }))
  const checked = hand({ caseId: `reporteditor:2026-11-17:${KEY}`, runId: 'reporteditor:2026-11-17', when: '2026-11-17' })
  const entryOf = (calls) => assembleEntries({ cases: [{ ...kase, signature: 'aaaa1111' }], calls, hands: new Map([[KEY, [checked]]]), owner: [], answers: new Map(), views: {} })[KEY]

  it('without a window: at most MAX_CALLS calls (unchanged)', () => {
    expect(callsByKey(runs).get(KEY).map((c) => c.reviewDate)).toEqual(DATES.slice(0, MAX_CALLS))
  })

  it('with a window: the shown five plus every call within windowDays of asOf', () => {
    expect(callsByKey(runs, { asOf: '2026-11-23', windowDays: 7 }).get(KEY).map((c) => c.reviewDate)).toEqual(DATES.slice(0, 6))
  })

  it('entry.calls stays the shown five; windowCalls holds them all; R-DUP decides from the 6-day-old FAIL PRODUCT call', () => {
    const entry = entryOf(callsByKey(runs, { asOf: '2026-11-23', windowDays: 7 }))
    expect(entry.calls).toHaveLength(MAX_CALLS)
    expect(entry.windowCalls.map((c) => c.reviewDate)).toEqual(DATES.slice(0, 6))
    const withSpec = { ...entry, windowCalls: entry.windowCalls.map((c) => ({ ...c, specChangedSince: [] })) }
    const out = duplicateEval({ ...kase, signature: 'aaaa1111' }, withSpec, { asOf: '2026-11-23', windowDays: 7 })
    expect(out.call?.runId).toBe('reporteditor:2026-11-17')
    expect(out.decision).toMatchObject({ class: 'POSSIBLE PROD', ruleId: 'R-DUP' })
  })
})
