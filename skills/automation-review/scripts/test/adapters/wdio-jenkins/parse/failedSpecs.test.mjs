import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseFailedSpecs } from '../../../../lib/adapters/wdio-jenkins/parse/failedSpecs.mjs'

const fixture = (name) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', name), 'utf8')

const DE = 'specs/regression/reportEditor/reportDerivedElements'

describe('parseFailedSpecs', () => {
  it('reads both FAILED in chrome lines of DerivedElements #23 with retries and lines', () => {
    expect(parseFailedSpecs(fixture('derivedElements-23.console.txt'))).toEqual([
      { spec: `${DE}/ReportEditor_derivedElementsEligibility.spec.js`, retries: 2, line: 71 },
      { spec: `${DE}/ReportEditor_derivedElements.spec.js`, retries: 2, line: 80 },
    ])
  })

  it('reads a 3-retries spec', () => {
    expect(parseFailedSpecs(fixture('reset-72.console.txt'))).toEqual([
      { spec: 'specs/regression/dossier/ResetFromInfoWindow.spec.js', retries: 3, line: 9 },
    ])
  })

  it('accepts a line without a worker prefix, a singular retry, or no retries', () => {
    const text = [
      'FAILED in chrome - file:///specs/a/One.spec.js (1 retry)',
      '[0-3] FAILED in chrome - file:///specs/b/Two.spec.js',
    ].join('\n')
    expect(parseFailedSpecs(text)).toEqual([
      { spec: 'specs/a/One.spec.js', retries: 1, line: 1 },
      { spec: 'specs/b/Two.spec.js', retries: 0, line: 2 },
    ])
  })

  it('ignores RUNNING and PASSED lines and returns [] for empty input', () => {
    const text = '[0-0] RUNNING in chrome - file:///specs/a/X.spec.js\n[0-0] PASSED in chrome - file:///specs/a/X.spec.js'
    expect(parseFailedSpecs(text)).toEqual([])
    expect(parseFailedSpecs('')).toEqual([])
  })

  it('accepts an array of lines', () => {
    expect(parseFailedSpecs(['x', 'FAILED in chrome - file:///specs/a/X.spec.js (2 retries)'])).toEqual([
      { spec: 'specs/a/X.spec.js', retries: 2, line: 2 },
    ])
  })
})
