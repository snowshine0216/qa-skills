import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyEvent, createProgressSink, initialProgress, progressLine } from '../../lib/collector/progress.mjs'

const T0 = '2026-11-29T01:00:00.000Z'
const at = (s) => new Date(Date.parse(T0) + s * 1000).toISOString()
const start = () => initialProgress({ sources: ['jira', 'github'], startedAt: T0, pid: 42 })

describe('applyEvent (pure)', () => {
  it('starts running with no current source', () => {
    expect(start()).toEqual({ state: 'running', pid: 42, startedAt: T0, updatedAt: T0, sources: ['jira', 'github'], current: null, completed: [] })
  })

  it('a source start sets it current and closes the previous one with its duration', () => {
    const one = applyEvent(start(), { type: 'source', source: 'jira', at: at(1) })
    expect(one.current).toEqual({ source: 'jira', index: 1, startedAt: at(1), step: null, done: null, total: null })
    const two = applyEvent(one, { type: 'source', source: 'github', at: at(91) })
    expect(two.current).toMatchObject({ source: 'github', index: 2 })
    expect(two.completed).toEqual([{ source: 'jira', seconds: 90 }])
    expect(one.completed).toEqual([]) // never mutated
  })

  it('a step updates the current source only', () => {
    const s = applyEvent(applyEvent(start(), { type: 'source', source: 'github', at: at(1) }), { type: 'step', source: 'github', step: 'defect-search', done: 25, total: 1084, at: at(5) })
    expect(s.current).toMatchObject({ step: 'defect-search', done: 25, total: 1084 })
    expect(s.updatedAt).toBe(at(5))
    expect(applyEvent(s, { type: 'step', source: 'jira', step: 'x', done: 1, total: 2, at: at(6) }).current.step).toBe('defect-search')
  })

  it('a stage (settle, write) closes the last source and names the stage', () => {
    const s = applyEvent(applyEvent(start(), { type: 'source', source: 'github', at: at(0) }), { type: 'stage', stage: 'write', at: at(10) })
    expect(s.current).toEqual({ source: null, index: null, startedAt: at(10), step: 'write', done: null, total: null })
    expect(s.completed).toEqual([{ source: 'github', seconds: 10 }])
  })

  it('end records the outcome and the total seconds', () => {
    const s = applyEvent(applyEvent(start(), { type: 'source', source: 'jira', at: at(0) }), { type: 'end', ok: false, error: 'BOOM', at: at(30) })
    expect(s).toMatchObject({ state: 'error', error: 'BOOM', finishedAt: at(30), seconds: 30, current: null })
    expect(applyEvent(start(), { type: 'end', ok: true, at: at(3) }).state).toBe('done')
  })
})

describe('progressLine (pure)', () => {
  it('names the source position, step and counts', () => {
    const s = applyEvent(applyEvent(start(), { type: 'source', source: 'github', at: at(0) }), { type: 'step', source: 'github', step: 'defect-search', done: 250, total: 1084, at: at(65) })
    expect(progressLine(s)).toBe('[collect +65s] 2/2 github · defect-search 250/1084')
  })

  it('says when a source started and when the run ended', () => {
    expect(progressLine(applyEvent(start(), { type: 'source', source: 'jira', at: at(2) }))).toBe('[collect +2s] 1/2 jira')
    const done = applyEvent(applyEvent(start(), { type: 'source', source: 'jira', at: at(0) }), { type: 'end', ok: true, at: at(70) })
    expect(progressLine(done)).toBe('[collect +70s] done · jira 70s')
  })
})

describe('createProgressSink (I/O edge, real temp dir)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'hs-progress-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('writes the snapshot file on every event and prints lines only when verbose', () => {
    const lines = []
    const clock = [at(0), at(1), at(2)]
    const sink = createProgressSink({ path: join(dir, 'p.json'), sources: ['jira'], verbose: true, write: (l) => lines.push(l), now: () => clock.shift(), pid: 7 })
    sink({ type: 'source', source: 'jira' })
    expect(JSON.parse(readFileSync(join(dir, 'p.json'), 'utf8'))).toMatchObject({ state: 'running', pid: 7, current: { source: 'jira' } })
    sink({ type: 'end', ok: true })
    expect(JSON.parse(readFileSync(join(dir, 'p.json'), 'utf8')).state).toBe('done')
    expect(lines).toEqual(['[collect +1s] 1/1 jira\n', '[collect +2s] done · jira 1s\n'])
  })

  it('prints a step line only when the step changes, at its last item, or 5 s after the last line', () => {
    const lines = []
    const clock = [0, 0, 1, 2, 7, 8, 9, 9].map(at)
    const sink = createProgressSink({ path: join(dir, 'p.json'), sources: ['github'], verbose: true, write: (l) => lines.push(l), now: () => clock.shift() })
    sink({ type: 'source', source: 'github' })                                         // +0 printed
    sink({ type: 'step', source: 'github', step: 'pr-files', done: 0, total: 4 })     // +1 new step: printed
    sink({ type: 'step', source: 'github', step: 'pr-files', done: 1, total: 4 })     // +2 quiet
    sink({ type: 'step', source: 'github', step: 'pr-files', done: 2, total: 4 })     // +7 5 s later: printed
    sink({ type: 'step', source: 'github', step: 'pr-files', done: 3, total: 4 })     // +8 quiet
    sink({ type: 'step', source: 'github', step: 'pr-files', done: 4, total: 4 })     // +9 last item: printed
    sink({ type: 'end', ok: true })                                                     // +9 printed
    expect(lines.map((l) => l.trim().replace(/^\[collect \+\d+s\] /, ''))).toEqual([
      '1/1 github', '1/1 github · pr-files 0/4', '1/1 github · pr-files 2/4', '1/1 github · pr-files 4/4', 'done · github 9s',
    ])
    expect(JSON.parse(readFileSync(join(dir, 'p.json'), 'utf8')).completed).toEqual([{ source: 'github', seconds: 9 }])
  })

  it('is quiet without verbose and never throws when the file cannot be written', () => {
    const lines = []
    const sink = createProgressSink({ path: join(dir, 'missing', 'deeper', '\0bad'), sources: [], verbose: false, write: (l) => lines.push(l) })
    expect(() => sink({ type: 'end', ok: true })).not.toThrow()
    expect(lines).toEqual([])
  })
})
