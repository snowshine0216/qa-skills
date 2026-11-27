import { describe, expect, it } from 'vitest'
import { fixCaseAt, sessionFileOf, sessionTargetsOf } from '../../lib/metrics/sessionFiles.mjs'

// schedule-log.jsonl lines shaped like the 2026-11-19 pilot (lib/qa-review/scheduleLog.mjs; no secrets in them).
const line = (session, runId, startedAt, endedAt, over = {}) => ({ slot: '2026-11-19T09:50:00Z', profile: 'afternoon', runId, session, startedAt, endedAt, state: 're-rendered', exitCode: 0, ...over })
const LINES = [
  line('A', 'afternoon:2026-11-19', '2026-11-19T09:57:53Z', '2026-11-19T10:01:35Z', { state: 'handed-off' }),
  line('B', 'afternoon:2026-11-19', '2026-11-19T10:01:35Z', '2026-11-19T10:01:48Z', { state: 'handed-off' }),
  line('B', 'afternoon:2026-11-19', '2026-11-19T10:11:04Z', '2026-11-19T10:14:42Z'),
  line('A', 'afternoon:2026-11-19-2', '2026-11-19T10:17:31Z', '2026-11-19T10:21:03Z', { state: 'handed-off' }),
  line('D', 'afternoon:2026-11-19-2', '2026-11-19T11:00:00Z', '2026-11-19T11:20:00Z'),
]

describe('sessionFileOf', () => {
  it('reads <profile>-<UTC start>-<letter>.json', () => {
    expect(sessionFileOf('afternoon-20261119T095753Z-A.json')).toEqual({ name: 'afternoon-20261119T095753Z-A.json', profile: 'afternoon', letter: 'A', startedAt: '2026-11-19T09:57:53Z' })
    expect(sessionFileOf('library-home-20261126T070000Z-D.json')).toMatchObject({ profile: 'library-home', letter: 'D' })
  })
  it.each(['afternoon-fires.jsonl', 'afternoon-20261119T095753Z-A.err.log', 'afternoon-20261119T095753Z-E.json', 'notes.json'])('skips %s', (name) => {
    expect(sessionFileOf(name)).toBeNull()
  })
})

describe('sessionTargetsOf: file name + schedule lines → the run of each session', () => {
  const names = ['afternoon-20261119T101104Z-B.json', 'afternoon-20261119T095753Z-A.json', 'afternoon-20261119T100135Z-B.json', 'afternoon-fires.jsonl', 'afternoon-20261119T095753Z-A.err.log']

  it('matches by profile, session letter and a start inside the line, oldest first; other files are left out', () => {
    expect(sessionTargetsOf({ names, lines: LINES })).toEqual([
      { name: 'afternoon-20261119T095753Z-A.json', profile: 'afternoon', letter: 'A', startedAt: '2026-11-19T09:57:53Z', runId: 'afternoon:2026-11-19' },
      { name: 'afternoon-20261119T100135Z-B.json', profile: 'afternoon', letter: 'B', startedAt: '2026-11-19T10:01:35Z', runId: 'afternoon:2026-11-19' },
      { name: 'afternoon-20261119T101104Z-B.json', profile: 'afternoon', letter: 'B', startedAt: '2026-11-19T10:11:04Z', runId: 'afternoon:2026-11-19' },
    ])
  })

  it('a file stamped a few seconds after the line start (the helper ran in between) still matches that line', () => {
    expect(sessionTargetsOf({ names: ['afternoon-20261119T101733Z-A.json'], lines: LINES })[0].runId).toBe('afternoon:2026-11-19-2')
  })

  it('no matching line (another letter, another profile, outside every line, a line with no run) → runId null', () => {
    const noRun = line('A', null, '2026-11-20T09:00:00Z', '2026-11-20T09:05:00Z', { state: 'skipped', reason: 'no-run' })
    const names2 = ['afternoon-20261119T095800Z-C.json', 'grid-20261119T095800Z-A.json', 'afternoon-20261119T120000Z-A.json', 'afternoon-20261120T090000Z-A.json']
    expect(sessionTargetsOf({ names: names2, lines: [...LINES, noRun] }).map((t) => t.runId)).toEqual([null, null, null, null])
  })
})

describe('fixCaseAt: the case a session D worked on', () => {
  const fix = (caseId, { from = null, to = null, sessionAt = null, resultAt = null, skill = 'automation-review-fix' } = {}) => ({
    caseId, session: sessionAt ? { caseId, startedAt: sessionAt } : null, result: resultAt ? { status: 'draft-pr', at: resultAt } : null,
    stamps: from ? [{ skill, sessionId: 's', startedAt: from, endedAt: to }] : [],
  })
  const START = '2026-11-19T11:00:05Z'

  it('the fix whose automation-review-fix window holds the session start', () => {
    const fixes = [fix('r:k1', { from: '2026-11-19T10:00:00Z', to: '2026-11-19T10:30:00Z' }), fix('r:k2', { from: '2026-11-19T10:59:58Z', to: '2026-11-19T11:30:00Z' })]
    expect(fixCaseAt({ fixes, startedAt: START })).toBe('r:k2')
  })

  it('an open window (no end stamp) holds every later start', () => {
    expect(fixCaseAt({ fixes: [fix('r:k1', { from: '2026-11-19T10:59:58Z' })], startedAt: START })).toBe('r:k1')
  })

  it('no window: the fix with the earliest result at or after the start (finish-fix records it after the session)', () => {
    const fixes = [fix('r:old', { resultAt: '2026-11-18T10:00:00Z' }), fix('r:late', { resultAt: '2026-11-19T12:40:00Z' }), fix('r:own', { resultAt: '2026-11-19T11:25:00Z' })]
    expect(fixCaseAt({ fixes, startedAt: START })).toBe('r:own')
  })

  it('a fix that started after the session is never its case; other skills’ stamps are not fix windows', () => {
    expect(fixCaseAt({ fixes: [fix('r:k1', { sessionAt: '2026-11-19T11:10:00Z', resultAt: '2026-11-19T11:25:00Z' })], startedAt: START })).toBeNull()
    expect(fixCaseAt({ fixes: [fix('r:k1', { from: '2026-11-19T10:59:58Z', skill: 'automation-review' })], startedAt: START })).toBeNull()
    expect(fixCaseAt({ fixes: [], startedAt: START })).toBeNull()
  })
})
