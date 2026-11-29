import { describe, expect, it } from 'vitest'
import { applyEvent, initialProgress, progressLine } from '../../lib/collector/progress.mjs'

const T0 = '2026-11-29T01:00:00.000Z'
const at = (s) => new Date(Date.parse(T0) + s * 1000).toISOString()
const start = () => initialProgress({ sources: ['jira', 'github'], startedAt: T0, pid: 42 })

describe('applyEvent (pure)', () => {
  it('starts running with no current source', () => {
    expect(start()).toEqual({ state: 'running', pid: 42, processStart: null, startedAt: T0, updatedAt: T0, sources: ['jira', 'github'], current: null, completed: [] })
    expect(initialProgress({ sources: [], startedAt: T0, pid: 42, processStart: 'Sun Nov 29 09:00:00 2026' }).processStart).toBe('Sun Nov 29 09:00:00 2026')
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
