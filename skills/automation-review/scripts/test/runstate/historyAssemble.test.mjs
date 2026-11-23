// assembleEntries (pure half of buildHistory): what R-DUP reads per earlier call.
import { describe, it, expect } from 'vitest'
import { assembleEntries } from '../../lib/runstate/historyAssemble.mjs'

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
