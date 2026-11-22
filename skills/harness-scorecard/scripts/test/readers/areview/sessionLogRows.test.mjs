import { describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { applySessionLogs, preferScheduled } from '../../../lib/readers/areview/sessionLogRows.mjs'
import { joinSessionLogs, placeSession } from '../../../lib/readers/areview/sessionLogs.mjs'
import { SECRET, logName, scheduleLine, sessionJson } from './sessionLogFixtures.mjs'

const READ_AT = '2026-11-22T02:00:00.000Z'
const RUN = 'automation-review/afternoon/2026-11-19'
const FIX = `${RUN}/handoff/fix/afternoon_2026-11-19_j_s_TC1`
const T = { A: '2026-11-19T09:57:53Z', B: '2026-11-19T10:01:35Z', C: '2026-11-19T10:30:00Z', D: '2026-11-19T10:40:00Z' }
const END = { A: T.B, B: '2026-11-19T10:01:48Z', C: '2026-11-19T10:35:00Z', D: '2026-11-19T10:55:00Z' }

const scheduled = (entries) => {
  const files = entries.map(([letter, sessionId, extra]) => ({ name: logName(T[letter], letter), value: sessionJson({ sessionId, ...extra }) }))
  const lines = entries.map(([letter]) => scheduleLine({ session: letter, startedAt: T[letter], endedAt: END[letter] }))
  const fixes = [{ slug: 'afternoon_2026-11-19_j_s_TC1', caseId: 'afternoon:2026-11-19:j:s:TC1', startedAt: '2026-11-19T10:39:50Z' }]
  return joinSessionLogs({ files, scheduleLines: lines }).sessions.map((s) => placeSession(s, fixes))
}

// A session-usage row as readUsage builds it from a stamp (abridged).
const stampedRow = (sessionId, skill, facts) => ({
  id: `session-usage:claude:${sessionId}`, lane: 'session-usage', date: '2026-11-19', project: null, view: null, job: null, model: 'claude-opus-5-5',
  facts: { runtime: 'claude', sessionId, runs: [{ skill, runDir: RUN }], firstStartedAt: T.A, lastEndedAt: null, warnings: [], ...facts },
  source: { kind: 'usage-claude', ref: `harness-scorecard/cache/usage/claude-${sessionId}.json`, hash: null, readAt: READ_AT },
})
const PRICED = { status: 'priced', costUsd: 2.9, costSource: 'priced', costSkipReason: null, rateAsOf: '2026-11-01', tokens: { input: 1, output: 1, cacheRead: 1, cacheCreation: 1 }, activeMs: null, timeSkipReason: 'NO_USAGE' }
const REPORTED = { status: 'reported', costUsd: 3, costSource: 'reported', costSkipReason: null, tokens: { input: 30, output: 300, cacheRead: 3000, cacheCreation: 30000 }, activeMs: 1000, timeSkipReason: null }
const OTHER_RUN_COST = { id: 'run-cost:claude:sa:x', lane: 'run-cost', facts: { sessionId: 'sa' } }

describe('applySessionLogs: stamped sessions (A, B) keep their row', () => {
  const rows = [stampedRow('sa', 'automation-review', PRICED), stampedRow('sb', 'automation-review-hand', REPORTED), OTHER_RUN_COST]
  const out = applySessionLogs({ rows, sessions: scheduled([['A', 'sa'], ['B', 'sb']]), readAt: READ_AT })

  it('adds no row: never two rows for one session', () => {
    expect(out.rows.map((r) => r.id)).toEqual(rows.map((r) => r.id))
    expect(out.notes).toEqual({ merged: ['session-usage:claude:sa', 'session-usage:claude:sb'], created: [] })
  })

  it('a priced row takes the -p reported total and says where it came from', () => {
    const a = out.rows[0]
    expect(a.facts).toMatchObject({
      status: 'reported', costUsd: 3, costSource: 'reported-session-json', costSkipReason: null, activeMs: 536650, timeSkipReason: null,
      tokens: { input: 30, output: 300, cacheRead: 3000, cacheCreation: 30000 }, runs: [{ skill: 'automation-review', runDir: RUN }],
      scheduled: { letter: 'A', runId: 'afternoon:2026-11-19', slot: '2026-11-18T05:30:00Z', profile: 'afternoon', file: 'afternoon-20261119T095753Z-A.json' },
      previousCost: { status: 'priced', costUsd: 2.9, costSource: 'priced' },
    })
    expect(a.facts).not.toHaveProperty('rateAsOf')
    expect(a.model).toBe('claude-sonnet-5-5')
    expect(a.source).toEqual(rows[0].source)
  })

  it('a complete reported row keeps its own cost and gains the schedule facts', () => {
    expect(out.rows[1].facts).toEqual({ ...rows[1].facts, scheduled: expect.objectContaining({ letter: 'B' }) })
  })

  it('a partial report or a row with no reading prefers the -p total too', () => {
    const partial = stampedRow('sa', 'automation-review', { ...REPORTED, costUsd: 0.4, reportedPartial: true, reportedFrom: T.B, firstUsageAt: T.A })
    const none = stampedRow('sb', 'automation-review-hand', { status: 'not-covered', costUsd: null, costSource: null, costSkipReason: 'NO_LOG', tokens: null })
    const [a, b] = applySessionLogs({ rows: [partial, none], sessions: scheduled([['A', 'sa'], ['B', 'sb']]), readAt: READ_AT }).rows
    expect(a.facts).toMatchObject({ status: 'reported', costUsd: 3, costSource: 'reported-session-json' })
    expect(a.facts).not.toHaveProperty('reportedPartial')
    expect(b.facts).toMatchObject({ status: 'reported', costUsd: 3, costSource: 'reported-session-json' })
  })
})

describe('applySessionLogs: unstamped sessions (C, D) get their rows', () => {
  const out = applySessionLogs({ rows: [], sessions: scheduled([['C', 'sc'], ['D', 'sd', { cost: 1.25, isError: true }]]), readAt: READ_AT })
  const byId = Object.fromEntries(out.rows.map((r) => [r.id, r]))

  it('a session-usage row and one run-cost row each; every row valid, no result text', () => {
    expect(out.rows.map((r) => r.id)).toEqual([
      'session-usage:claude:sc', `run-cost:claude:sc:${RUN}#file`,
      'session-usage:claude:sd', `run-cost:claude:sd:${FIX}`,
    ])
    expect(out.notes.created).toEqual(out.rows.map((r) => r.id))
    out.rows.forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
    expect(JSON.stringify(out.rows)).not.toContain(SECRET)
  })

  it('session C: reported total, tokens, AI time, the file stage of its run', () => {
    expect(byId['session-usage:claude:sc']).toMatchObject({
      date: '2026-11-19', model: 'claude-sonnet-5-5',
      facts: {
        status: 'reported', costUsd: 3, costSource: 'reported-session-json', activeMs: 536650, tokens: { input: 30, output: 300, cacheRead: 3000, cacheCreation: 30000 },
        runs: [{ skill: 'automation-review-file', runDir: RUN }], firstStartedAt: T.C, lastEndedAt: END.C, scheduled: { letter: 'C' },
      },
      source: { kind: 'usage-claude', ref: 'output/automation-review/logs/sessions/afternoon-20261119T103000Z-C.json' },
    })
    expect(byId[`run-cost:claude:sc:${RUN}#file`]).toMatchObject({
      lane: 'run-cost',
      facts: {
        skill: 'automation-review-file', runDir: RUN, runKey: `${RUN}#file`, sessionId: 'sc', window: { start: T.C, end: END.C }, stepsFrom: 'session-json', sharedWith: [],
        steps: [{ name: 'file', status: 'ok', wallMs: 219556, activeMs: 536650, aiMs: 536650, gateWaitMs: 0, usd: 3, usdSource: 'reported', tokens: { input: 30, output: 300, cacheRead: 3000, cacheCreation: 30000 } }],
        totals: { usd: 3, usdSource: 'reported', wallMs: 219556, aiMs: 536650, gateWaitMs: 0, unpricedModels: [] },
        session: { restOfSession: { usd: 0 }, shared: { usd: 0, runs: [] }, notRecorded: { usd: 0, runs: [] } },
      },
      source: { kind: 'usage-run-cost' },
    })
    expect(byId[`run-cost:claude:sc:${RUN}#file`].facts.steps[0].byModel).toEqual({
      'claude-opus-5-5': { tokens: { input: 10, output: 100, cacheRead: 1000, cacheCreation: 10000 }, usd: 1 },
      'claude-sonnet-5-5': { tokens: { input: 20, output: 200, cacheRead: 2000, cacheCreation: 20000 }, usd: 2 },
    })
  })

  it('session D: the agent work of its case fix folder; an error session still counts its cost', () => {
    expect(byId['session-usage:claude:sd'].facts).toMatchObject({ costUsd: 1.25, runs: [{ skill: 'automation-review-fix', runDir: FIX }], scheduled: { letter: 'D' } })
    expect(byId[`run-cost:claude:sd:${FIX}`].facts).toMatchObject({
      skill: 'automation-review-fix', runDir: FIX, steps: [{ name: 'agent work', status: 'error', usd: 1.25, usdSource: 'reported' }], totals: { usd: 1.25 },
    })
  })
})

describe('applySessionLogs: a session D whose case is unknown', () => {
  const files = [{ name: logName(T.D, 'D'), value: sessionJson({ sessionId: 'sd', cost: 0.5 }) }]
  const lines = [scheduleLine({ session: 'D', startedAt: T.D, endedAt: END.D })]
  const [placed] = joinSessionLogs({ files, scheduleLines: lines }).sessions.map((s) => placeSession(s, []))
  const out = applySessionLogs({ rows: [], sessions: [placed], readAt: READ_AT })

  it('lies on the review run folder, keyed `#fix` so it is never the analyze run', () => {
    expect(out.rows.map((r) => r.id)).toEqual(['session-usage:claude:sd', `run-cost:claude:sd:${RUN}#fix`])
    expect(out.rows[1].facts).toMatchObject({ skill: 'automation-review-fix', runDir: RUN, runKey: `${RUN}#fix`, totals: { usd: 0.5 } })
    out.rows.forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
  })
})

describe('preferScheduled', () => {
  it('a scheduled total fills a session with no complete report; a complete report stays', () => {
    const sessions = scheduled([['A', 'sa'], ['B', 'sb']])
    expect(preferScheduled({ 'claude:sa': null, 'claude:sb': 2.5, 'codex:c': null }, sessions)).toEqual({ 'claude:sa': 3, 'claude:sb': 2.5, 'codex:c': null })
  })
})
