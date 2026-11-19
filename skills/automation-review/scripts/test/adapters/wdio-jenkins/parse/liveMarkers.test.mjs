import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseLiveMarkers } from '../../../../lib/adapters/wdio-jenkins/parse/liveMarkers.mjs'

const fixture = (name) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', name), 'utf8')

const MSG_06 = 'Error: Can\'t call $ on element with selector "#mstrdossierPromptEditor, .mstrPromptEditor" because element wasn\'t found'
const FATAL = 'FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory'
const PROMPTS_SPEC ='tests/wdio/specs/regression/reportEditor/reportFilterTransitions/ReportEditor_filterPrompts.spec.js'

describe('parseLiveMarkers on ReportFilter_Transitions #24 (heap crash, no Failed Detail)', () => {
  const text = fixture('reportFilterTransitions-24.console.txt')
  const all = parseLiveMarkers(text)
  const tc06 = all.find((t) => t.tcId === 'BCIN-9416_06')

  it('reports TCs whose last outcome is a ❌ or a crash: BCIN-9416_06 and _13', () => {
    expect(all.map((t) => [t.worker, t.tcId])).toEqual([['0-1', 'BCIN-9416_06'], ['0-1', 'BCIN-9416_13']])
  })

  it('keeps the title, worker and first start line of the TC', () => {
    expect(tc06.title).toBe('saves Month filter plus a standalone Region prompt as a new filter, then edits the prompt title and both reports pick up the new title')
    expect(tc06.line).toBe(60)
  })

  it('makes each ❌ one attempt, in console order', () => {
    expect(tc06.attempts.map((a) => [a.n, a.line])).toEqual([[1, 88], [2, 275], [3, 340]])
  })

  it('takes the <PREFIX>_FAILURE line as the attempt message', () => {
    expect(tc06.attempts[0].messages[0]).toEqual({ text: MSG_06, line: 65 })
    expect(tc06.attempts.map((a) => a.messages[0].text)).toEqual([MSG_06, MSG_06, MSG_06])
  })

  it('records the message and Error in blocks as line ranges ending at the ❌', () => {
    expect(tc06.attempts[0].ranges).toEqual([{ from: 65, to: 76 }, { from: 81, to: 88 }])
  })

  it('keeps tests/wdio stack frames, deduplicated', () => {
    expect(tc06.frames).toContainEqual(expect.objectContaining({ path: PROMPTS_SPEC, line: 1022 }))
    const keys = tc06.frames.map((f) => `${f.path}:${f.line}:${f.col}:${f.fn}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('does not report a TC that failed and then passed on a spec retry (BCIN-9416_08, _10)', () => {
    expect(all.some((t) => ['BCIN-9416_08', 'BCIN-9416_10', 'BCIN-9416_11', 'BCIN-9416_12'].includes(t.tcId))).toBe(false)
  })

  it('reports a TC cut by the worker crash on every attempt (BCIN-9416_13): one attempt per FATAL ERROR', () => {
    const tc13 = all.find((t) => t.tcId === 'BCIN-9416_13')
    expect(tc13.line).toBe(125)
    expect(tc13.attempts.map((a) => [a.n, a.line])).toEqual([[1, 212], [2, 288], [3, 352]])
    expect(tc13.attempts[0].messages).toEqual([{ text: `worker crashed during this test: ${FATAL}`, line: 212 }])
    expect(tc13.attempts[0].ranges).toEqual([{ from: 125, to: 125 }, { from: 212, to: 212 }])
  })

  it('a TC cut at the end of a scope (no crash in range) is not reported', () => {
    expect(parseLiveMarkers(text, { worker: '0-1', from: 1, to: 211 }).some((t) => t.tcId === 'BCIN-9416_13')).toBe(false)
  })

  it('a scope bounds the worker and the lines: the first spec run of [0-1] has _06 and _08 failed', () => {
    const first = parseLiveMarkers(text, { worker: '0-1', from: 1, to: 211 })
    expect(first.map((t) => [t.tcId, t.attempts.length])).toEqual([['BCIN-9416_06', 1], ['BCIN-9416_08', 1]])
    expect(first[1].attempts[0].messages[0]).toEqual({ text: 'Error: Prompt Value (Number) lacks a confirmed containing identity edge', line: 111 })
  })

  it('a scope on another worker sees that worker only', () => {
    expect(parseLiveMarkers(text, { worker: '0-0' })).toEqual([])
  })
})

describe('parseLiveMarkers on synthetic lines', () => {
  const lines = (...xs) => xs.join('\n')

  it('a started then passed TC is not reported', () => {
    expect(parseLiveMarkers(lines('[0-0] 👉👇 [ABC-1_01] works', '[0-0] 👉✅ [ABC-1_01] works'))).toEqual([])
  })

  it('a TC cut by a crash and passed on a later attempt is not reported', () => {
    const text = lines('[0-0] 👉👇 [ABC-1_06] t', '[0-0] FATAL ERROR: heap', '[0-0] RETRYING in chrome - file:///specs/a.spec.js', '[0-0] 👉👇 [ABC-1_06] t', '[0-0] 👉✅ [ABC-1_06] t')
    expect(parseLiveMarkers(text)).toEqual([])
  })

  it('a TC started and left open when the next TC starts is not reported', () => {
    expect(parseLiveMarkers(lines('[0-0] 👉👇 [ABC-1_07] t', '[0-0] 👉👇 [ABC-1_08] u', '[0-0] 👉✅ [ABC-1_08] u', '[0-0] FATAL ERROR: heap'))).toEqual([])
  })

  it('a crash on another worker does not cut the TC', () => {
    expect(parseLiveMarkers(lines('[0-0] 👉👇 [ABC-1_09] t', '[0-1] FATAL ERROR: heap', '[0-0] 👉✅ [ABC-1_09] t'))).toEqual([])
  })

  it('a worker exit (RETRYING/FAILED line) with no FATAL ERROR cuts the open TC with that line', () => {
    const [tc] = parseLiveMarkers(lines('[0-0] 👉👇 [ABC-1_10] t', '[0-0] FAILED in chrome - file:///specs/a.spec.js'))
    expect(tc.attempts).toEqual([{ n: 1, line: 2, messages: [{ text: 'worker crashed during this test: FAILED in chrome - file:///specs/a.spec.js', line: 2 }], ranges: [{ from: 1, to: 1 }, { from: 2, to: 2 }] }])
  })

  it('a skipped TC is not reported', () => {
    expect(parseLiveMarkers(lines('[0-0] 👉👇 [ABC-1_01] t', '[0-0] 👉🚫 [ABC-1_01] t'))).toEqual([])
  })

  it('an Error in for the TC with no ❌ before the crash counts as a failed attempt', () => {
    const text = lines(
      '[0-3] 👉👇 [ABC-1_02] breaks',
      '[0-3] Error in "Suite ABC-1 [ABC-1_02] breaks"',
      'Error: boom happened',
      '    at Foo.bar (file:///w/tests/wdio/pageObjects/Foo.js:10:5)',
      '[0-3] FATAL ERROR: JavaScript heap out of memory',
    )
    const [tc] = parseLiveMarkers(text)
    expect(tc).toMatchObject({ tcId: 'ABC-1_02', worker: '0-3', title: 'breaks' })
    expect(tc.attempts).toEqual([{ n: 1, line: 2, messages: [{ text: 'Error: boom happened', line: 3 }], ranges: [{ from: 2, to: 4 }] }])
    expect(tc.frames).toEqual([{ path: 'tests/wdio/pageObjects/Foo.js', line: 10, col: 5, fn: 'Foo.bar', consoleLine: 4 }])
  })

  it('a ❌ with no message keeps an empty message list', () => {
    const [tc] = parseLiveMarkers(lines('[0-0] 👉👇 [ABC-1_03] t', '[0-0] 👉❌ [ABC-1_03] t'))
    expect(tc.attempts).toEqual([{ n: 1, line: 2, messages: [], ranges: [{ from: 2, to: 2 }] }])
  })

  it('ignores Error in lines with no TC id (hooks) and short ids', () => {
    const text = lines('[0-0] Error in ""after all" hook"', '[0-0] 👉👇 [_04] t', '[0-0] 👉❌ [_04] t')
    expect(parseLiveMarkers(text)).toEqual([])
  })

  it('does not take another TC\'s _FAILURE line as the message', () => {
    const text = lines('[0-0] 👉👇 [ABC-1_05] t', '[0-0] X_PRIMARY_FAILURE ABC-1_99 Error: other', '[0-0] 👉❌ [ABC-1_05] t')
    expect(parseLiveMarkers(text)[0].attempts[0].messages).toEqual([])
  })
})
