import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readSessionLogs } from '../../../lib/readers/areview/sessionLogsRead.mjs'
import { logName, scheduleLine, sessionJson } from './sessionLogFixtures.mjs'

const RUN_FOLDER = '2026-11-21-2'
const SLUG = 'afternoon_2026-11-21-2_wdio-jenkins_LibraryWeb_CustomApp_GranularControl_Pipeline_TC90192_04'
const CASE = 'afternoon:2026-11-21-2:wdio-jenkins:LibraryWeb_CustomApp_GranularControl_Pipeline:TC90192_04'
const D_START = '2026-11-21T15:15:41Z'

describe('readSessionLogs (real temp data root)', () => {
  let dataRoot, base
  const write = (rel, text) => {
    mkdirSync(join(base, rel, '..'), { recursive: true })
    writeFileSync(join(base, rel), text)
  }
  const sessionFile = (startedAt, letter, value) => write(`logs/sessions/${logName(startedAt, letter)}`, typeof value === 'string' ? value : JSON.stringify(value))

  beforeEach(() => {
    dataRoot = mkdtempSync(join(tmpdir(), 'hs-sessionlogs-'))
    base = join(dataRoot, 'output', 'automation-review')
  })
  afterEach(() => { rmSync(dataRoot, { recursive: true, force: true }) })

  it('no logs folder → nothing, no notes', () => {
    expect(readSessionLogs({ dataRoot })).toEqual({ sessions: [], unmatched: [], files: 0 })
  })

  it('joins session files to the schedule log, places D in its fix folder, lists the rest', () => {
    sessionFile('2026-11-21T15:00:00Z', 'A', sessionJson({ sessionId: 'sa' }))
    write(`logs/sessions/${logName('2026-11-21T15:00:00Z', 'A').replace('.json', '.err.log')}`, '')
    write('logs/sessions/afternoon-fires.jsonl', '{}\n')
    write('logs/sessions/stray.json', '{}')
    sessionFile('2026-11-21T15:30:00Z', 'B', '{not json')
    sessionFile(D_START, 'D', sessionJson({ sessionId: 'sd', cost: 1.5 }))
    write('registry/schedule-log.jsonl', [
      scheduleLine({ runId: `afternoon:${RUN_FOLDER}`, session: 'A', startedAt: '2026-11-21T15:00:00Z', endedAt: '2026-11-21T15:10:00Z' }),
      'not a line',
      scheduleLine({ runId: `afternoon:${RUN_FOLDER}`, session: 'D', startedAt: D_START, endedAt: '2026-11-21T15:40:00Z', state: 'hand-done' }),
    ].map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n'))
    write(`afternoon/${RUN_FOLDER}/handoff/fix/${SLUG}/fix-session.json`, JSON.stringify({ caseId: CASE, startedAt: '2026-11-21T15:15:20Z', manifest: '/x/manifest.json' }))
    const out = readSessionLogs({ dataRoot })
    expect(out.files).toBe(4)
    expect(out.sessions.map((s) => [s.letter, s.reading.sessionId, s.runDir, s.caseSlug])).toEqual([
      ['A', 'sa', `automation-review/afternoon/${RUN_FOLDER}`, null],
      ['D', 'sd', `automation-review/afternoon/${RUN_FOLDER}/handoff/fix/${SLUG}`, SLUG],
    ])
    expect(out.unmatched).toEqual([
      { file: 'afternoon-20261121T153000Z-B.json', reason: 'NOT_JSON' },
      { file: 'stray.json', reason: 'NAME' },
    ])
  })

  it('a symlinked session file is not read, and is listed', () => {
    const outside = join(dataRoot, 'outside.json')
    writeFileSync(outside, JSON.stringify(sessionJson({ sessionId: 'sx' })))
    mkdirSync(join(base, 'logs', 'sessions'), { recursive: true })
    symlinkSync(outside, join(base, 'logs', 'sessions', logName('2026-11-21T15:00:00Z', 'A')))
    expect(readSessionLogs({ dataRoot })).toEqual({ sessions: [], unmatched: [{ file: 'afternoon-20261121T150000Z-A.json', reason: 'NOT_A_FILE' }], files: 1 })
  })
})
