import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  parseFailedSpecFiles,
  expandTcToken,
} from '../../../../lib/adapters/wdio-jenkins/parse/failedSpecFiles.mjs'

const fixture = (name) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', name), 'utf8')

const ids = (prefix, suffixes) => suffixes.map((s) => `${prefix}_${s}`)

describe('parseFailedSpecFiles on DerivedElements #23', () => {
  const parsed = parseFailedSpecFiles(fixture('derivedElements-23.console.txt'))

  it('yields BCIN-152_01..06, _10, _11 from Failed test cases with its line', () => {
    expect(parsed.failedTestCases).toEqual(ids('BCIN-152', ['01', '02', '03', '04', '05', '06', '10', '11']))
    expect(parsed.failedTestCasesLine).toBe(105)
  })

  it('yields the per-spec lists with failed counts and header lines', () => {
    expect(parsed.bySpec).toEqual([
      {
        spec: 'reportDerivedElements/ReportEditor_derivedElements.spec.js',
        failedCount: 6,
        tcIds: ids('BCIN-152', ['01', '02', '03', '04', '05', '06']),
        line: 93,
      },
      {
        spec: 'reportDerivedElements/ReportEditor_derivedElementsEligibility.spec.js',
        failedCount: 2,
        tcIds: ids('BCIN-152', ['10', '11']),
        line: 100,
      },
    ])
    expect(parsed.unexpanded).toEqual([])
  })
})

describe('parseFailedSpecFiles on other consoles', () => {
  it('keeps the console order of Failed test cases (ReportFilter_Transitions #18)', () => {
    const parsed = parseFailedSpecFiles(fixture('reportFilterTransitions-18.console.txt'))
    expect(parsed.failedTestCases).toEqual(ids('BCIN-9416', ['02', '04', '06', '08', '13', '01', '07']))
    expect(parsed.bySpec.map((s) => [s.spec, s.failedCount, s.tcIds.length])).toEqual([
      ['reportFilterTransitions/ReportEditor_filterPrompts.spec.js', 5, 5],
      ['reportFilterTransitions/ReportEditor_filterTransitions.spec.js', 2, 2],
    ])
  })

  it('reads an id without a suffix (Menubar #1031)', () => {
    const parsed = parseFailedSpecFiles(fixture('menubar-1031.console.txt'))
    expect(parsed.failedTestCases).toEqual(['TC85654'])
    expect(parsed.bySpec).toEqual([
      { spec: 'reportEditor/ReportEditor_menubar.spec.js', failedCount: 1, tcIds: ['TC85654'], line: 18 },
    ])
  })

  it('returns an empty result when the blocks are absent', () => {
    expect(parseFailedSpecFiles('nothing here')).toEqual({
      bySpec: [],
      failedTestCases: [],
      failedTestCasesLine: null,
      unexpanded: [],
    })
  })
})

describe('shorthand ids', () => {
  it('expands "TC99187_04 / _05"', () => {
    expect(expandTcToken('TC99187_04 / _05')).toEqual({ ids: ['TC99187_04', 'TC99187_05'], unexpanded: [] })
  })

  it('expands slash lists without underscores', () => {
    expect(expandTcToken('BCIN-9446_03/04/05/07').ids).toEqual(ids('BCIN-9446', ['03', '04', '05', '07']))
  })

  it('expands a range keeping zero padding', () => {
    expect(expandTcToken('TC99187_02-05').ids).toEqual(ids('TC99187', ['02', '03', '04', '05']))
    expect(expandTcToken('TC97485_10/_02-03').ids).toEqual(ids('TC97485', ['10', '02', '03']))
  })

  it('reports wildcards as unexpanded, never as ids', () => {
    expect(expandTcToken('BCIN-9252_*')).toEqual({ ids: [], unexpanded: ['BCIN-9252_*'] })
    expect(expandTcToken('TC1_01/_x')).toEqual({ ids: ['TC1_01'], unexpanded: ['TC1_01/_x'] })
  })

  it('expands shorthand inside the blocks and lists wildcards with their line', () => {
    const text = [
      'Failed Spec Files:',
      'a/A.spec.js(3 failed)',
      '- TC99187_04 / _05',
      '- TC5_*',
      '',
      'Failed test cases:',
      'TC99187_04 / _05,TC1_02-03,TC5_*',
    ].join('\n')
    const parsed = parseFailedSpecFiles(text)
    expect(parsed.bySpec[0].tcIds).toEqual(['TC99187_04', 'TC99187_05'])
    expect(parsed.failedTestCases).toEqual(['TC99187_04', 'TC99187_05', 'TC1_02', 'TC1_03'])
    expect(parsed.unexpanded).toEqual([
      { token: 'TC5_*', line: 4 },
      { token: 'TC5_*', line: 7 },
    ])
  })
})
