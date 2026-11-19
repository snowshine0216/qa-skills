import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSpecRuns } from '../../../../lib/adapters/wdio-jenkins/parse/specRuns.mjs'

const fixture = (name) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', name), 'utf8')

const RE = 'specs/regression/reportEditor'
const FT = `${RE}/reportFilterTransitions`

describe('parseSpecRuns: which specs ran, their last reporter status, the test-case summary', () => {
  it.each([
    ['menubar-1040.console.txt (green)', 'menubar-1040.console.txt',
      [{ spec: `${RE}/ReportEditor_menubar.spec.js`, status: 'PASSED', line: 12 }],
      { total: 1, passed: 1, failed: 0, line: 17 }],
    ['menubar-1031.console.txt (FAILED line only, no RUNNING line kept)', 'menubar-1031.console.txt',
      [{ spec: `${RE}/ReportEditor_menubar.spec.js`, status: 'FAILED', line: 7 }],
      { total: 1, passed: 0, failed: 1, line: 14 }],
    ['derivedElements-23 (two specs, RUNNING then FAILED)', 'derivedElements-23.console.txt',
      [
        { spec: `${RE}/reportDerivedElements/ReportEditor_derivedElements.spec.js`, status: 'FAILED', line: 80 },
        { spec: `${RE}/reportDerivedElements/ReportEditor_derivedElementsEligibility.spec.js`, status: 'FAILED', line: 71 },
      ],
      { total: 13, passed: 5, failed: 8, line: 89 }],
    ['reportFilterTransitions-24 (retries; the last status wins)', 'reportFilterTransitions-24.console.txt',
      [
        { spec: `${FT}/ReportEditor_filterPersistence.spec.js`, status: 'PASSED', line: 250 },
        { spec: `${FT}/ReportEditor_filterPrompts.spec.js`, status: 'FAILED', line: 356 },
        { spec: `${FT}/ReportEditor_filterTransitions.spec.js`, status: 'PASSED', line: 94 },
      ],
      { total: 8, passed: 8, failed: 0, line: 367 }],
  ])('%s', (_, file, specs, summary) => {
    expect(parseSpecRuns(fixture(file))).toEqual({ specs, summary })
  })

  it('reads lines with or without a worker prefix, RETRYING counts as ran', () => {
    const text = [
      'RUNNING in chrome - file:///specs/a/One.spec.js',
      '[0-3] RETRYING in chrome - file:///specs/b/Two.spec.js (1 retries)',
    ].join('\n')
    expect(parseSpecRuns(text)).toEqual({
      specs: [{ spec: 'specs/a/One.spec.js', status: 'RUNNING', line: 1 }, { spec: 'specs/b/Two.spec.js', status: 'RETRYING', line: 2 }],
      summary: null,
    })
  })

  it('a spec only resolved from the xml (selectTC) did not run; empty input gives nothing', () => {
    expect(parseSpecRuns('[selectTC.ts]: Resolve xml to 1 specFiles: "a/One.spec.js"')).toEqual({ specs: [], summary: null })
    expect(parseSpecRuns('')).toEqual({ specs: [], summary: null })
    expect(parseSpecRuns(null)).toEqual({ specs: [], summary: null })
  })
})
