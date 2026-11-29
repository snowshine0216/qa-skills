import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createProgressSink } from '../../lib/collector/progressSink.mjs'

const T0 = '2026-11-29T01:00:00.000Z'
const at = (s) => new Date(Date.parse(T0) + s * 1000).toISOString()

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
    expect(JSON.parse(readFileSync(join(dir, 'p.json'), 'utf8'))).toHaveProperty('processStart')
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
