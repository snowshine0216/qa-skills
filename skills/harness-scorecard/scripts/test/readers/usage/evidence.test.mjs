// Bot evidence files (SPEC-by-function §3): receipts/evidence.json, written by a bot when the
// skill's own stamp is missing (e.g. on cursor). Never priced without a session the readers know.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { groupSessions } from '../../../lib/readers/usage/sessionRows.mjs'
import { parseStamp, readStamps } from '../../../lib/readers/usage/stamps.mjs'

const REL = 'qa-test-run/BCIN-1/runs/r1/receipts/evidence.json'
const evidence = (over = {}) => ({
  schema: 1, skill: 'qa-test-run', engine: 'cursor', sessionId: null, model: 'gpt-6-sol',
  startedAt: '2026-11-16T01:00:00Z', endedAt: '2026-11-16T02:00:00Z', ...over,
})
const parse = (value, rel = REL) => parseStamp({ rel, text: JSON.stringify(value) })

describe('parseStamp on evidence.json', () => {
  it('no session id: an uncovered run that names its engine and model', () => {
    expect(parse(evidence()).stamp).toEqual({
      skill: 'qa-test-run', runtime: 'unknown', sessionId: null, engine: 'cursor', model: 'gpt-6-sol',
      startedAt: '2026-11-16T01:00:00Z', endedAt: '2026-11-16T02:00:00Z', runDir: 'qa-test-run/BCIN-1/runs/r1',
    })
  })

  it('RTT verify (owner 2026-11-17): the Jira Bot and QA-Test Bot each write one under rtt-verify/<KEY>/<run>/', () => {
    const rel = 'rtt-verify/BCIN-152/20261117T0200Z-jira-bot/receipts/evidence.json'
    expect(parse(evidence({ skill: 'rtt-verify', engine: 'claude', sessionId: 's-1' }), rel).stamp).toMatchObject({
      skill: 'rtt-verify', runtime: 'claude', sessionId: 's-1', runDir: 'rtt-verify/BCIN-152/20261117T0200Z-jira-bot',
    })
  })

  it('a session id on a runtime with a reader counts like a stamp', () => {
    expect(parse(evidence({ engine: 'codex', sessionId: 'thread-1' })).stamp).toMatchObject({ runtime: 'codex', sessionId: 'thread-1' })
  })

  it('a session id on an engine with no reader stays uncovered', () => {
    expect(parse(evidence({ engine: 'native', sessionId: 'x1' })).stamp).toMatchObject({ runtime: 'unknown', sessionId: null, engine: 'native' })
  })

  it.each([
    ['free text as the engine', { engine: 'my laptop' }, 'ENGINE'],
    ['free text as the model', { model: 'the big one' }, 'MODEL'],
    ['a bad session id', { sessionId: '../x' }, 'SESSION_ID'],
    ['another skill folder', { skill: 'qa-test-plan' }, 'SKILL_FOLDER_MISMATCH'],
    ['a local time', { startedAt: '2026-11-16 09:00' }, 'TIME'],
  ])('quarantines %s', (_, over, detail) => {
    expect(parse(evidence(over))).toEqual({ quarantine: { ref: REL, reason: 'STAMP_INVALID', detail } })
  })
})

describe('readStamps: a real stamp wins over evidence.json', () => {
  let root
  afterEach(() => root && rmSync(root, { recursive: true, force: true }))

  it('evidence.json is ignored when the same receipts folder has a session stamp', () => {
    root = mkdtempSync(join(tmpdir(), 'harness-evidence-'))
    const dir = join(root, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'receipts')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'evidence.json'), JSON.stringify(evidence({ engine: 'claude', sessionId: 'other' })))
    writeFileSync(join(dir, 'session-claude-abc.json'), JSON.stringify({ schema: 1, skill: 'qa-test-run', runtime: 'claude', sessionId: 'abc', startedAt: '2026-11-16T01:00:00Z', endedAt: null }))
    expect(readStamps(root).stamps.map((s) => s.sessionId)).toEqual(['abc'])
  })
})

describe('readStamps and groupSessions', () => {
  let root
  afterEach(() => root && rmSync(root, { recursive: true, force: true }))

  it('finds evidence.json next to stamps; uncovered engines are counted by name', () => {
    root = mkdtempSync(join(tmpdir(), 'harness-evidence-'))
    const dir = join(root, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'receipts')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'evidence.json'), JSON.stringify(evidence()))
    const { stamps, quarantine } = readStamps(root)
    expect(quarantine).toEqual([])
    const grouped = groupSessions(stamps)
    expect(grouped.sessions).toEqual([])
    expect(grouped.unknownRuntimeRuns).toEqual(['qa-test-run/BCIN-1/runs/r1'])
    expect(grouped.uncoveredEngines).toEqual([{ engine: 'cursor', runs: 1 }])
  })
})
