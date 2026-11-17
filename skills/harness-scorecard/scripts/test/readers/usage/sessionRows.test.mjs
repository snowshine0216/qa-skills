import { describe, expect, it } from 'vitest'
import { buildSessionRow, groupSessions, notCoveredReading } from '../../../lib/readers/usage/sessionRows.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const READ_AT = '2026-11-16T02:00:00.000Z'
const st = (overrides = {}) => ({
  skill: 'qa-wdio-fix-jobs', runtime: 'claude', sessionId: 'abc',
  startedAt: '2026-10-27T17:00:00.000Z', endedAt: '2026-10-27T18:00:00.000Z', runDir: 'qa-wdio-fix-jobs/A', ...overrides,
})
const reading = {
  runtime: 'claude', sessionId: 'abc', status: 'reported', costUsd: 1.25, costSource: 'reported', costSkipReason: null,
  tokens: { input: 1, output: 2, cacheRead: 3, cacheCreation: 4 }, models: [{ id: 'claude-opus-5-5', costUsd: 1.25, outputTokens: 2 }],
  primaryModel: 'claude-opus-5-5', records: 1, skipped: 0, readAt: '2026-11-16T01:00:00.000Z',
}

describe('groupSessions (pure)', () => {
  it('groups stamps by runtime + session id; unknown-runtime stamps become a run list', () => {
    const stamps = [st(), st({ runDir: 'qa-wdio-fix-jobs/B' }), st({ runtime: 'codex', sessionId: 'abc' }), st({ runtime: 'unknown', sessionId: null, runDir: 'qa-test-plan/K' }), st({ runtime: 'unknown', sessionId: null, runDir: 'qa-test-plan/K' })]
    const out = groupSessions(stamps)
    expect(out.sessions.map((s) => [s.runtime, s.sessionId, s.stamps.length])).toEqual([['claude', 'abc', 2], ['codex', 'abc', 1]])
    expect(out.unknownRuntimeRuns).toEqual(['qa-test-plan/K'])
  })
})

describe('notCoveredReading (pure)', () => {
  it('is a not-covered reading with no numbers', () => {
    expect(notCoveredReading('codex', 'x', 'NO_READER')).toEqual({
      runtime: 'codex', sessionId: 'x', status: 'not-covered', costUsd: null, costSource: null, costSkipReason: 'NO_READER',
      tokens: null, models: [], primaryModel: null, records: null, skipped: null, warnings: [],
      activeMs: null, timeSkipReason: 'NO_READER',
    })
  })
})

describe('buildSessionRow (pure)', () => {
  const session = { runtime: 'claude', sessionId: 'abc', stamps: [st({ runDir: 'qa-wdio-fix-jobs/B' }), st(), st({ startedAt: '2026-10-26T15:30:00.000Z', endedAt: '2026-10-26T16:00:00.000Z' })] }

  it('builds one valid session-usage row: Shanghai date of the earliest start, facts = reading without readAt + runs', () => {
    const row = buildSessionRow(session, reading, READ_AT)
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
    const { readAt: _drop, ...rest } = reading
    expect(row).toEqual({
      id: 'session-usage:claude:abc', lane: 'session-usage', date: '2026-10-26', project: null, view: null, job: null, model: 'claude-opus-5-5',
      facts: { ...rest, runs: [{ skill: 'qa-wdio-fix-jobs', runDir: 'qa-wdio-fix-jobs/A' }, { skill: 'qa-wdio-fix-jobs', runDir: 'qa-wdio-fix-jobs/B' }], firstStartedAt: '2026-10-26T15:30:00.000Z', lastEndedAt: '2026-10-27T18:00:00.000Z' },
      source: { kind: 'usage-claude', ref: 'harness-scorecard/cache/usage/claude-abc.json', hash: null, readAt: READ_AT },
    })
  })

  it('the same reading read at another time gives identical facts (no readAt churn)', () => {
    expect(buildSessionRow(session, { ...reading, readAt: 'x' }, READ_AT).facts).toEqual(buildSessionRow(session, reading, '2026-11-17T00:00:00.000Z').facts)
  })

  it('no start time: falls back to the earliest end, then to readAt; model null without a primary model', () => {
    const noStart = { ...session, stamps: [st({ startedAt: null, endedAt: '2026-10-28T20:00:00.000Z' })] }
    expect(buildSessionRow(noStart, reading, READ_AT).date).toBe('2026-10-29')
    const noTimes = { ...session, stamps: [st({ startedAt: null, endedAt: null })] }
    const row = buildSessionRow(noTimes, notCoveredReading('claude', 'abc', 'NO_LOG'), READ_AT)
    expect(row).toMatchObject({ date: '2026-11-16', model: null, facts: { firstStartedAt: null, lastEndedAt: null, status: 'not-covered' } })
  })

  it('a Grok receipt session: the report day dates the row and is kept in facts', () => {
    const grok = { runtime: 'grok', sessionId: 'g1', stamps: [{ skill: 'grok-review-bot', runtime: 'grok', sessionId: 'g1', startedAt: null, endedAt: null, runDir: '20261117-afternoon', reportDay: '2026-11-17' }] }
    const row = buildSessionRow(grok, notCoveredReading('grok', 'g1', 'NO_USAGE'), READ_AT)
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
    expect(row).toMatchObject({ date: '2026-11-17', source: { kind: 'usage-grok' }, facts: { reportDay: '2026-11-17', runs: [{ skill: 'grok-review-bot', runDir: '20261117-afternoon' }] } })
  })

  it('a stamp-only session has no reportDay key (unchanged digests)', () => {
    expect(buildSessionRow(session, reading, READ_AT).facts).not.toHaveProperty('reportDay')
  })
})
