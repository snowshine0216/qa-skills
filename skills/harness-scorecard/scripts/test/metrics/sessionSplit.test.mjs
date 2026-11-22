// One session's spend for one function from its run-cost rows (SPEC-verify-areview-cost §3 rule 2). Pure.
import { describe, expect, it } from 'vitest'
import { runCostBySession, runRowsOf, splitSession } from '../../lib/metrics/sessionSplit.mjs'

const part = (usd, runs = []) => ({ usd, tokens: null, runs })
const summary = (patch = {}) => ({ transcriptFound: true, restOfSession: part(1), shared: part(0), notRecorded: part(0), ...patch })
const row = (runKey, skill, totals, session = summary()) => ({ id: `run-cost:claude:s1:${runKey}`, lane: 'run-cost', facts: { skill, runKey, sessionId: 's1', totals, session } })
const tok = (input) => ({ input, output: 0, cacheRead: 0, cacheCreation: 0 })
const totals = (usd, aiMs, usdSource = 'priced') => ({ usd, aiMs, wallMs: 1_000_000, usdSource, tokens: tok(usd ?? 0) })
const own = new Set(['automation-review', 'automation-review-hand'])
const owned = new Set([...own, 'defect-verify'])

describe('splitSession', () => {
  it('null when the function has no run-cost row in the session, or the transcript was not read', () => {
    expect(splitSession({ runRows: [row('v', 'defect-verify', totals(1, 1))], own, owned })).toBeNull()
    expect(splitSession({ runRows: [row('a', 'automation-review', null, summary({ transcriptFound: false }))], own, owned })).toBeNull()
  })

  it('Σ own runs; a reported run alone with no parts is not priced; the rest of session is outsideUsd', () => {
    expect(splitSession({ runRows: [row('a', 'automation-review', totals(2, 10, 'reported'), summary({ restOfSession: part(0) }))], own, owned }))
      .toEqual({ runs: 1, costUsd: 2, activeMs: 10, tokens: tok(2), priced: false, paidParts: [], across: { listed: false, costUsd: 0, parts: [] }, outsideUsd: 0 })
  })

  it('active time is the runs\' AI time (aiMs), never their wall time, plus the parts the function pays', () => {
    const s = summary({ notRecorded: { usd: 0.5, tokens: tok(1), aiMs: 7, runs: ['n'], byRun: [{ id: 'n', runs: ['n'], usd: 0.5, tokens: tok(1), aiMs: 7 }] } })
    const out = splitSession({ runRows: [row('a', 'automation-review', totals(2, 10), s), row('n', 'automation-review', null, s)], own, owned })
    expect(out).toMatchObject({ activeMs: 17, costUsd: 2.5, tokens: tok(3) })
  })

  it('a run total with no aiMs (a row collected before it existed) leaves active time unknown, never its wall time', () => {
    const out = splitSession({ runRows: [row('a', 'automation-review', { usd: 1, wallMs: 50, usdSource: 'priced', tokens: tok(1) })], own, owned })
    expect(out.activeMs).toBeNull()
  })

  it('a run of a skill no function owns (a fix before its function exists) is listed across, never dropped', () => {
    const s = summary()
    const out = splitSession({ runRows: [row('a', 'automation-review', totals(2, 10), s), row('f', 'automation-review-fix', totals(1.5, 5), s)], own, owned })
    expect(out).toMatchObject({ costUsd: 2, priced: true, across: { listed: true, costUsd: 1.5 }, outsideUsd: 1 })
  })

  it('a session whose parts do not reconcile is not split: null, so the whole-session rule applies', () => {
    expect(splitSession({ runRows: [row('a', 'automation-review', totals(2, 10), summary({ reconciled: false }))], own, owned })).toBeNull()
    expect(splitSession({ runRows: [row('a', 'automation-review', totals(2, 10), summary({ reconciled: true }))], own, owned })).not.toBeNull()
  })

  it('an unpriced own run nulls the counted USD, never 0', () => {
    expect(splitSession({ runRows: [row('a', 'automation-review', totals(null, 10))], own, owned }).costUsd).toBeNull()
  })
})

describe('runCostBySession / runRowsOf', () => {
  it('groups run-cost rows by runtime and session id, and finds a session row\'s own', () => {
    const rows = [row('a', 'automation-review', null), { id: 'session-usage:claude:s1', lane: 'session-usage', facts: { runtime: 'claude', sessionId: 's1' } }]
    const by = runCostBySession(rows)
    expect(runRowsOf(by, rows[1]).map((r) => r.facts.runKey)).toEqual(['a'])
    expect(runRowsOf(by, { facts: { runtime: 'codex', sessionId: 's1' } })).toEqual([])
  })
})
