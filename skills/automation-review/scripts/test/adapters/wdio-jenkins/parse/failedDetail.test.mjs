import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseFailedDetail } from '../../../../lib/adapters/wdio-jenkins/parse/failedDetail.mjs'

const fixture = (name) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', name), 'utf8')

const DE_SPEC = 'specs/regression/reportEditor/reportDerivedElements/ReportEditor_derivedElements.spec.js'
const ELIG_SPEC = 'specs/regression/reportEditor/reportDerivedElements/ReportEditor_derivedElementsEligibility.spec.js'

describe('parseFailedDetail on DerivedElements #23', () => {
  const cases = parseFailedDetail(fixture('derivedElements-23.console.txt'))
  const tc01 = cases.find((c) => c.tcId === 'BCIN-152_01')

  it('lists every failed TC with its spec, title and header line', () => {
    expect(cases.map((c) => [c.tcId, c.spec])).toEqual([
      ...['01', '02', '03', '04', '05', '06'].map((s) => [`BCIN-152_${s}`, DE_SPEC]),
      ['BCIN-152_10', ELIG_SPEC],
      ['BCIN-152_11', ELIG_SPEC],
    ])
    expect(tc01.title).toBe('creates a List from report objects and persists its grid result')
    expect(tc01.line).toBe(109)
  })

  it('gives 3 attempts to every TC', () => {
    expect(cases.map((c) => c.attempts.map((a) => a.n))).toEqual(cases.map(() => [1, 2, 3]))
    expect(tc01.attempts.map((a) => a.line)).toEqual([110, 118, 126])
  })

  it('keeps the same first message across the 3 attempts of BCIN-152_01', () => {
    const first = tc01.attempts.map((a) => a.messages[0])
    expect(first[0]).toEqual({
      text: 'The existing Item Category should contain exactly one Books - Miscellaneous',
      line: 111,
    })
    expect(new Set(first.map((m) => m.text)).size).toBe(1)
    expect(tc01.attempts.map((a) => a.messages.length)).toEqual([2, 2, 2])
    expect(tc01.attempts[0].messages[1].text).toMatch(/^Error: Can't call doubleClick on element/)
  })

  it('drops "error properties:" metadata lines from messages', () => {
    const tc02 = cases.find((c) => c.tcId === 'BCIN-152_02')
    const texts = tc02.attempts.flatMap((a) => a.messages.map((m) => m.text))
    expect(texts.every((t) => !t.includes('error properties'))).toBe(true)
  })

  it('collects distinct stack frames under tests/wdio for specs and page objects', () => {
    expect(tc01.frames).toEqual([
      {
        path: `tests/wdio/${DE_SPEC}`,
        line: 160,
        col: 18,
        fn: 'UserContext.<anonymous>',
        consoleLine: 113,
      },
      {
        path: 'tests/wdio/pageObjects/base/BasePage.js',
        line: 1003,
        col: 9,
        fn: 'ReportDerivedElementDialog.doubleClick',
        consoleLine: 115,
      },
      {
        path: 'tests/wdio/pageObjects/report/reportEditor/derivedElements/ReportDerivedElementDialog.js',
        line: 131,
        col: 9,
        fn: 'ReportDerivedElementDialog.insertAvailableElement',
        consoleLine: 116,
      },
      { path: `tests/wdio/${DE_SPEC}`, line: 161, col: 13, fn: 'UserContext.<anonymous>', consoleLine: 117 },
    ])
  })
})

describe('parseFailedDetail variants', () => {
  it('reads single-attempt TCs next to 3-attempt TCs (ReportFilter_Transitions #18)', () => {
    const cases = parseFailedDetail(fixture('reportFilterTransitions-18.console.txt'))
    expect(cases.map((c) => [c.tcId, c.attempts.length])).toEqual([
      ['BCIN-9416_02', 1], ['BCIN-9416_04', 1], ['BCIN-9416_06', 1], ['BCIN-9416_08', 1],
      ['BCIN-9416_13', 1], ['BCIN-9416_01', 3], ['BCIN-9416_07', 3],
    ])
  })

  it('reads 4 attempts and frames given as plain absolute paths (Reset #72)', () => {
    const [tc] = parseFailedDetail(fixture('reset-72.console.txt'))
    expect(tc.tcId).toBe('TC56748')
    expect(tc.attempts.map((a) => a.n)).toEqual([1, 2, 3, 4])
    expect(tc.frames.map((f) => f.path)).toEqual([
      'tests/wdio/utils/TakeScreenshot.ts',
      'tests/wdio/specs/regression/dossier/ResetFromInfoWindow.spec.js',
      'tests/wdio/specs/regression/dossier/ResetFromInfoWindow.spec.js',
    ])
    expect(tc.frames[0].fn).toBe('takeScreenshotByElement')
  })

  it('keeps wrapped continuation lines that are not frames (Menubar #1031)', () => {
    const [tc] = parseFailedDetail(fixture('menubar-1031.console.txt'))
    const msg = tc.attempts[0].messages[1]
    expect(msg.line).toBe(32)
    expect(msg.text.split('\n')).toHaveLength(4)
    expect(msg.text.split('\n')[1]).toBe('(Session info: chrome=139.0.7258.154)')
    expect(tc.frames.some((f) => f.path.startsWith('tests/wdio/utils/patched-selector.js'))).toBe(true)
  })

  it('treats a TC without run markers as a single attempt', () => {
    const text = [
      '------------------------------ Failed Detail ------------------------------',
      'specs/a/A.spec.js(1 failed)',
      '  [TC1_01] does a thing:',
      '      - Failed:Error: boom',
      '        at async UserContext.<anonymous> (file:///w/job/tests/wdio/specs/a/A.spec.js:12:3)',
      '[allure-cleaner] Started to scan',
      '  [TC9_99] not part of the block:',
    ].join('\n')
    expect(parseFailedDetail(text)).toEqual([
      {
        tcId: 'TC1_01',
        title: 'does a thing',
        spec: 'specs/a/A.spec.js',
        line: 3,
        attempts: [{ n: 1, line: 3, messages: [{ text: 'Error: boom', line: 4 }] }],
        frames: [{ path: 'tests/wdio/specs/a/A.spec.js', line: 12, col: 3, fn: 'UserContext.<anonymous>', consoleLine: 5 }],
      },
    ])
  })

  it('returns [] when there is no Failed Detail block', () => {
    expect(parseFailedDetail('Failed test cases:\nTC1')).toEqual([])
  })
})
