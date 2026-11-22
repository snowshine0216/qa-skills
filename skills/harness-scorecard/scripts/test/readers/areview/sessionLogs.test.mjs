import { describe, expect, it } from 'vitest'
import { joinSessionLogs, parseLogName, placeSession, readingOfSessionJson, runDirOfRunId } from '../../../lib/readers/areview/sessionLogs.mjs'
import { SECRET, logName, scheduleLine, sessionJson } from './sessionLogFixtures.mjs'

const A_START = '2026-11-19T09:57:53Z'
const B_START = '2026-11-19T10:01:35Z'
const lineA = scheduleLine({ session: 'A', startedAt: A_START, endedAt: B_START })
const lineB = scheduleLine({ session: 'B', startedAt: B_START, endedAt: '2026-11-19T10:01:48Z' })

describe('parseLogName', () => {
  it('reads profile, start and letter from <profile>-<ts>-<letter>.json', () => {
    expect(parseLogName('afternoon-20261119T095753Z-A.json')).toEqual({ profile: 'afternoon', startedAt: A_START, letter: 'A' })
    expect(parseLogName('report-editor-20261119T101104Z-D.json')).toEqual({ profile: 'report-editor', startedAt: '2026-11-19T10:11:04Z', letter: 'D' })
  })

  it('anything else is not a session log', () => {
    for (const name of ['afternoon-20261119T095753Z-E.json', 'afternoon-fires.jsonl', 'afternoon-20261119T095753Z-A.err.log', 'notes.json']) {
      expect(parseLogName(name)).toBeNull()
    }
  })
})

describe('readingOfSessionJson', () => {
  it('the reported total, tokens summed over modelUsage, models by cost, active time = duration_api_ms; no result text', () => {
    const { reading, wallMs, isError } = readingOfSessionJson(sessionJson({ sessionId: 'a3fabf16' }))
    expect(reading).toMatchObject({
      runtime: 'claude', sessionId: 'a3fabf16', status: 'reported', costUsd: 3, costSource: 'reported-session-json', costSkipReason: null,
      tokens: { input: 30, output: 300, cacheRead: 3000, cacheCreation: 30000 }, primaryModel: 'claude-sonnet-5-5',
      activeMs: 536650, timeSkipReason: null,
    })
    expect(reading.models.map((m) => [m.id, m.costUsd])).toEqual([['claude-sonnet-5-5', 2], ['claude-opus-5-5', 1]])
    expect(wallMs).toBe(219556)
    expect(isError).toBe(false)
    expect(JSON.stringify(reading)).not.toContain(SECRET)
  })

  it('an is_error session still reports its cost', () => {
    const { reading, isError } = readingOfSessionJson(sessionJson({ sessionId: 's-err', cost: 0.5, isError: true }))
    expect(reading).toMatchObject({ status: 'reported', costUsd: 0.5 })
    expect(isError).toBe(true)
  })

  it('no session id, a bad session id or not a result → a problem', () => {
    expect(readingOfSessionJson({ type: 'result', total_cost_usd: 1 })).toEqual({ problem: 'SESSION_ID' })
    expect(readingOfSessionJson(sessionJson({ sessionId: 'bad id/..' }))).toEqual({ problem: 'SESSION_ID' })
    expect(readingOfSessionJson([1])).toEqual({ problem: 'NOT_SESSION_RESULT' })
  })

  it('no total → tokens-only, never 0', () => {
    const { reading } = readingOfSessionJson({ ...sessionJson({ sessionId: 's1' }), total_cost_usd: null })
    expect(reading).toMatchObject({ status: 'tokens-only', costUsd: null, costSkipReason: 'COST_NOT_REPORTED' })
  })
})

describe('runDirOfRunId', () => {
  it('<profile>:<folder> → automation-review/<profile>/<folder>', () => {
    expect(runDirOfRunId('afternoon:2026-11-19-2')).toBe('automation-review/afternoon/2026-11-19-2')
    expect(runDirOfRunId(null)).toBeNull()
    expect(runDirOfRunId('afternoon:../x')).toBeNull()
  })
})

describe('joinSessionLogs', () => {
  const file = (startedAt, letter, sessionId, extra = {}) => ({ name: logName(startedAt, letter), value: sessionJson({ sessionId, ...extra }) })

  it('joins each file to its line by profile, letter and start (to the second)', () => {
    const out = joinSessionLogs({ files: [file(A_START, 'A', 'sa'), file(B_START, 'B', 'sb')], scheduleLines: [lineA, lineB] })
    expect(out.unmatched).toEqual([])
    expect(out.sessions.map((s) => [s.file, s.letter, s.runId, s.slot, s.reading.sessionId])).toEqual([
      ['afternoon-20261119T095753Z-A.json', 'A', 'afternoon:2026-11-19', '2026-11-18T05:30:00Z', 'sa'],
      ['afternoon-20261119T100135Z-B.json', 'B', 'afternoon:2026-11-19', '2026-11-18T05:30:00Z', 'sb'],
    ])
    expect(out.sessions[0]).toMatchObject({ profile: 'afternoon', startedAt: A_START, endedAt: B_START, runDir: 'automation-review/afternoon/2026-11-19' })
  })

  it('a file stamped a few seconds after its line start still joins (the helper runs first)', () => {
    const late = { name: logName('2026-11-19T09:57:55Z', 'A'), value: sessionJson({ sessionId: 'sa' }) }
    expect(joinSessionLogs({ files: [late], scheduleLines: [lineA] }).sessions.map((s) => s.reading.sessionId)).toEqual(['sa'])
  })

  it('unknown names, bad JSON, no matching line and a repeated session are listed, not dropped', () => {
    const files = [
      { name: 'stray.json', value: {} },
      { name: logName(A_START, 'A'), problem: 'NOT_JSON' },
      file('2026-11-19T11:00:00Z', 'C', 'sc'),
      file(B_START, 'B', 'sb'),
      { name: logName(B_START, 'B', 'other'), value: sessionJson({ sessionId: 'sb' }) },
    ]
    const out = joinSessionLogs({ files, scheduleLines: [lineA, lineB, { ...lineB, profile: 'other', runId: 'other:2026-11-19' }] })
    expect(out.sessions.map((s) => s.reading.sessionId)).toEqual(['sb'])
    expect(out.unmatched).toEqual([
      { file: 'stray.json', reason: 'NAME' },
      { file: 'afternoon-20261119T095753Z-A.json', reason: 'NOT_JSON' },
      { file: 'afternoon-20261119T110000Z-C.json', reason: 'NO_SCHEDULE_LINE' },
      { file: 'other-20261119T100135Z-B.json', reason: 'DUPLICATE_SESSION' },
    ])
  })

  it('a line with no run → NO_RUN_ID', () => {
    const out = joinSessionLogs({ files: [file(A_START, 'A', 'sa')], scheduleLines: [{ ...lineA, runId: null, state: 'skipped' }] })
    expect(out).toEqual({ sessions: [], unmatched: [{ file: 'afternoon-20261119T095753Z-A.json', reason: 'NO_RUN_ID' }] })
  })
})

describe('placeSession (session D → its case fix folder)', () => {
  const RUN = 'automation-review/afternoon/2026-11-21-2'
  const d = (extra = {}) => ({ letter: 'D', runDir: RUN, startedAt: '2026-11-21T15:16:00Z', caseId: null, ...extra })
  const fixes = [
    { slug: 'case-old', caseId: 'afternoon:2026-11-21-2:j:s:TC1', startedAt: '2026-11-21T14:00:00Z' },
    { slug: 'case-new', caseId: 'afternoon:2026-11-21-2:j:s:TC2', startedAt: '2026-11-21T15:15:20Z' },
    { slug: 'case-later', caseId: 'afternoon:2026-11-21-2:j:s:TC3', startedAt: '2026-11-21T16:00:00Z' },
  ]

  it('the case the line names', () => {
    expect(placeSession(d({ caseId: 'afternoon:2026-11-21-2:j:s:TC1' }), fixes)).toMatchObject({ runDir: `${RUN}/handoff/fix/case-old`, caseSlug: 'case-old' })
  })

  it('else the fix whose fix-session.json started last before the session (prepare-fix runs first)', () => {
    expect(placeSession(d(), fixes)).toMatchObject({ runDir: `${RUN}/handoff/fix/case-new`, caseSlug: 'case-new' })
  })

  it('else the run folder', () => {
    expect(placeSession(d({ startedAt: '2026-11-21T13:00:00Z' }), fixes)).toMatchObject({ runDir: RUN, caseSlug: null })
    expect(placeSession(d(), [])).toMatchObject({ runDir: RUN, caseSlug: null })
  })

  it('other letters keep the run folder', () => {
    expect(placeSession({ letter: 'C', runDir: RUN, startedAt: '2026-11-21T15:16:00Z' }, fixes)).toMatchObject({ runDir: RUN, caseSlug: null })
  })
})
