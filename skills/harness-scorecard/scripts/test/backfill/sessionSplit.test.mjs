// One session's spend for one function from its run-cost rows (SPEC-verify-areview-cost §3 rule 2). Pure.
import { describe, expect, it } from 'vitest'
import { runCostBySession, runRowsOf, splitSession } from '../../lib/backfill/sessionSplit.mjs'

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

// Session parts (sessionParts.mjs) on plain summaries: each part is paid once or listed, never both.
describe('splitSession: shared overlap groups and listed parts', () => {
  const group = (id, runs, usd) => ({ id, runs, usd, tokens: tok(usd), aiMs: usd * 10 })
  const ids = (parts) => parts.map((p) => p.id)

  it('two overlaps: the group of own runs only is paid, the group touching another function is listed', () => {
    const s = summary({ restOfSession: part(0), shared: { groups: [group('a + h', ['a', 'h'], 1), group('a + v', ['a', 'v'], 2)] } })
    const runRows = [row('a', 'automation-review', totals(3, 30), s), row('h', 'automation-review-hand', totals(4, 40), s), row('v', 'defect-verify', totals(5, 50), s)]
    const out = splitSession({ runRows, own, owned })
    expect(out).toMatchObject({ runs: 2, costUsd: 8, activeMs: 80, tokens: tok(8), across: { listed: true, costUsd: 2 } })
    expect([ids(out.paidParts), ids(out.across.parts)]).toEqual([['a + h'], ['a + v']])
    const other = splitSession({ runRows, own: new Set(['defect-verify']), owned })
    expect([ids(other.paidParts), ids(other.across.parts)]).toEqual([[], ['a + v']])
  })

  it('a legacy shared part (runs, no groups) is one part, paid whole when all its runs are the function\'s', () => {
    const s = summary({ restOfSession: part(0), shared: { usd: 0.5, tokens: tok(1), aiMs: 5, runs: ['a', 'h'] } })
    const out = splitSession({ runRows: [row('a', 'automation-review', totals(2, 10), s), row('h', 'automation-review-hand', totals(1, 10), s)], own, owned })
    expect(out).toMatchObject({ costUsd: 3.5, activeMs: 25, paidParts: [{ id: 'a + h', usd: 0.5, aiMs: 5 }], across: { listed: false, parts: [] } })
  })

  it('a not-recorded part of a run no function owns is listed (never paid, never dropped)', () => {
    const s = summary({ restOfSession: part(0), notRecorded: { byRun: [group('x', ['x'], 0.7), group('a', ['a'], 0.3)] } })
    const out = splitSession({ runRows: [row('a', 'automation-review', totals(1, 10), s), row('x', 'automation-review-fix', null, s)], own, owned })
    expect(out).toMatchObject({ costUsd: 1.3, across: { listed: true, costUsd: 0.7 } })
    expect([ids(out.paidParts), ids(out.across.parts)]).toEqual([['a'], ['x']])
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
