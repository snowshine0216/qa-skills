// The CLI is the clock of a hand check (#1267, owner decision A): attempt times from evidence mtimes.
import { describe, expect, it } from 'vitest'
import { TIMES_FROM, attemptTimes, attemptsWithTimes, stepLogWithTimes } from '../../lib/hand/attemptTimes.mjs'

const at = (hhmmss) => Date.parse(`2026-11-24T${hhmmss}.250Z`)
const log = (n, over = {}) => ({ n, steps: [], outcome: 'expected', ...over })

// Three attempts: setup log at 06:30, then each attempt's screenshot and step log.
const MTIMES = {
  'setup.log.json': at('06:30:05'),
  'attempt-1.png': at('06:34:00'), 'attempt-1.json': at('06:34:10'),
  'attempt-2.png': at('06:41:00'), 'attempt-2.json': at('06:41:30'),
  'attempt-3.json': at('06:49:00'), 'attempt-3.png': at('06:48:00'),
  'REPRO.md': at('06:50:00'),
}
const LOGS = { 'attempt-1.json': log(1), 'attempt-2.json': log(2), 'attempt-3.json': log(3) }

describe('attemptTimes', () => {
  it('ends an attempt at its latest file, starts attempt 1 at the earliest evidence and attempt n at the end of n-1', () => {
    expect(attemptTimes({ mtimes: MTIMES, logs: LOGS })).toEqual({
      1: { startedAt: '2026-11-24T06:30:05Z', endedAt: '2026-11-24T06:34:10Z' },
      2: { startedAt: '2026-11-24T06:34:10Z', endedAt: '2026-11-24T06:41:30Z' },
      3: { startedAt: '2026-11-24T06:41:30Z', endedAt: '2026-11-24T06:49:00Z' },
    })
  })

  it('ignores the files the CLI writes (output.json, setup.json) and temp files', () => {
    const mtimes = { ...MTIMES, 'output.json': at('05:00:00'), 'setup.json': at('05:00:00'), '.x.tmp': at('05:00:00') }
    expect(attemptTimes({ mtimes, logs: LOGS })[1].startedAt).toBe('2026-11-24T06:30:05Z')
  })

  it('times a screenshot-only attempt (login rejected) and an attempt whose step log is not JSON', () => {
    expect(attemptTimes({ mtimes: { 'attempt-1.png': at('07:00:00') }, logs: {} })).toEqual({ 1: { startedAt: '2026-11-24T07:00:00Z', endedAt: '2026-11-24T07:00:00Z' } })
    expect(attemptTimes({ mtimes: { 'attempt-1.json': at('07:00:00') }, logs: { 'attempt-1.json': null } })[1].endedAt).toBe('2026-11-24T07:00:00Z')
  })

  it('a missing attempt leaves no gap in the chain: attempt 3 starts at the end of attempt 1', () => {
    const { 'attempt-2.png': _p, 'attempt-2.json': _j, ...mtimes } = MTIMES
    expect(attemptTimes({ mtimes, logs: LOGS })).toMatchObject({ 3: { startedAt: '2026-11-24T06:34:10Z' } })
    expect(attemptTimes({ mtimes, logs: LOGS })[2]).toBeUndefined()
  })

  it('nothing on disk: no times', () => {
    expect(attemptTimes({ mtimes: {}, logs: {} })).toEqual({})
  })

  // Crash-safe re-run: a step log the CLI already rewrote has a new mtime; its recorded times stand.
  it('keeps the times of a step log the CLI already marked, and ignores that file\'s mtime', () => {
    const marked = log(1, { startedAt: '2026-11-24T06:30:05Z', endedAt: '2026-11-24T06:34:10Z', timesFrom: TIMES_FROM })
    const mtimes = { ...MTIMES, 'attempt-1.json': at('09:00:00') }
    expect(attemptTimes({ mtimes, logs: { ...LOGS, 'attempt-1.json': marked } })).toEqual(attemptTimes({ mtimes: MTIMES, logs: LOGS }))
  })

  it('a marker with unparseable times is re-derived', () => {
    const bad = log(1, { startedAt: 'approximately 06:35', endedAt: 'x', timesFrom: TIMES_FROM })
    expect(attemptTimes({ mtimes: MTIMES, logs: { ...LOGS, 'attempt-1.json': bad } })[1]).toEqual({ startedAt: '2026-11-24T06:30:05Z', endedAt: '2026-11-24T06:34:10Z' })
  })
})

describe('stepLogWithTimes', () => {
  it('replaces the agent\'s own times with the CLI times and the marker, keeping every other field', () => {
    const agent = log(2, { startedAt: 'approximately 06:35', endedAt: '06:50:00Z', steps: [{ action: 'open', url: null, observation: 'ok' }] })
    const times = { startedAt: '2026-11-24T06:34:10Z', endedAt: '2026-11-24T06:41:30Z' }
    expect(stepLogWithTimes(agent, times)).toEqual({ ...agent, ...times, timesFrom: TIMES_FROM })
    expect(agent.startedAt).toBe('approximately 06:35')
  })

  it('without CLI times, drops the agent\'s times', () => {
    expect(stepLogWithTimes(log(1, { startedAt: 'guess', endedAt: 'guess' }), undefined)).toEqual(log(1))
  })
})

describe('attemptsWithTimes', () => {
  it('puts the CLI times on each output attempt by n and drops agent times it cannot replace', () => {
    const times = attemptTimes({ mtimes: MTIMES, logs: LOGS })
    const attempts = [{ n: 1, outcome: 'expected' }, { n: 4, outcome: 'expected', startedAt: 'guess' }, 'junk']
    expect(attemptsWithTimes(attempts, times)).toEqual([{ n: 1, outcome: 'expected', ...times[1] }, { n: 4, outcome: 'expected' }, 'junk'])
  })
})
