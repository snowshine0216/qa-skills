import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseFailedBuild } from '../../lib/extract/parseFailedBuild.mjs'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')

function readFixture(name) {
  return readFileSync(join(fixtures, name), 'utf8')
}

const LIBRARY_TCS = [
  'TC73977',
  'TC73978',
  'TC23592',
  'TC73976',
  'TC96787',
  'TC83617',
  'TC84217_01',
  'TC84217_02',
  'TC99551_02',
]

const SEARCH_TCS = ['TC70273', 'TC70274', 'TC70276', 'TC70309', 'TC70312']

const BASE_URL = 'https://mci-54nav-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'

describe('parseFailedBuild', () => {
  it('parses LibraryHomePage console: failed TCs, glued --baseUrl=, tester, spectre, Failed: line', () => {
    const parsed = parseFailedBuild({ consoleText: readFixture('libraryHomePage-console.txt') })
    expect(parsed.failedTcs).toEqual(LIBRARY_TCS)
    expect(parsed.baseUrl).toBe(BASE_URL)
    expect(parsed.testerUsername).toBe('mstr')
    expect(parsed.spectreUrls).toEqual([
      'http://10.23.33.4:3000/projects/wdio_ci/suites/library-main-page/runs/8995#test_7486480',
    ])
    expect(parsed.assertionLines).toEqual([
      'Failed:sortByDossierName, DossierName in Library should be Dossier Certified, instead we have Dossier renamed',
      'Failed:Screenshot "TC83617 - Library Page" doesn\'t match the baseline. Visit http://10.23.33.4:3000/projects/wdio_ci/suites/library-main-page/runs/8995#test_7486480 for details.',
    ])
    expect(parsed.failedTcs.includes('TC11111')).toBe(false)
  })

  it('parses GlobalSearchFilter failed TCs and leaves testerUsername null when the flag is absent', () => {
    const parsed = parseFailedBuild({ consoleText: readFixture('globalSearchFilter-console.txt') })
    expect(parsed.failedTcs).toEqual(SEARCH_TCS)
    expect(parsed.baseUrl).toBe(BASE_URL)
    expect(parsed.testerUsername).toBe(null)
    expect(parsed.spectreUrls).toEqual([
      'http://10.23.33.4:3000/projects/wdio_ci/suites/globalsearch_filteronsearch/runs/2324#test_7486290',
    ])
    expect(parsed.assertionLines).toEqual([
      'Failed:Screenshot "TC70273 - globalSearch_filterGUI_Initial" doesn\'t match the baseline. Visit http://10.23.33.4:3000/projects/wdio_ci/suites/globalsearch_filteronsearch/runs/2324#test_7486290 for details.',
    ])
    expect(parsed.failedTcs.includes('TC70000')).toBe(false)
  })

  it('does not add passing TCs from XML or a Passed test cases line', () => {
    const parsed = parseFailedBuild({
      consoleText: [
        '--baseUrl=https://example.test/MicroStrategyLibrary/',
        '<testcase name="TC11111" classname="LibraryHomePage"/>',
        '<testcase name="TC22222" classname="LibraryHomePage"/>',
        'Passed test cases: TC11111,TC22222',
        'Failed test cases: TC73977',
      ].join('\n'),
    })
    expect(parsed.failedTcs).toEqual(['TC73977'])
  })

  it('reads parameters from statusJson ParametersAction, overriding jobJson defaults', () => {
    const parsed = parseFailedBuild({
      jobJson: {
        property: [{
          parameterDefinitions: [
            { name: 'Branch', defaultParameterValue: { value: 'm2021' } },
            { name: 'ConfigFile', defaultParameterValue: { value: 'LibraryHomePage.config.xml' } },
            { name: 'ExtraArgs', defaultParameterValue: { value: '--foo' } },
            { name: 'webServerUsername', defaultParameterValue: { value: 'admin' } },
            { name: 'MaxRetry', defaultParameterValue: { value: '1' } },
            { name: 'TOLERANCE', defaultParameterValue: { value: '0' } },
            { name: 'tester', defaultParameterValue: { value: 'app' } },
          ],
        }],
      },
      statusJson: {
        actions: [{
          _class: 'hudson.model.ParametersAction',
          parameters: [
            { name: 'Branch', value: 'fix/library-home' },
            { name: 'ConfigFile', value: 'LibraryHomePage.config.xml' },
            { name: 'ExtraArgs', value: '' },
            { name: 'webServerUsername', value: 'administrator' },
            { name: 'MaxRetry', value: '2' },
            { name: 'TOLERANCE', value: '0.15' },
            { name: 'tester', value: 'mstr' },
          ],
        }],
      },
      consoleText: '',
    })
    expect(parsed.parameters).toEqual({
      Branch: 'fix/library-home',
      ConfigFile: 'LibraryHomePage.config.xml',
      ExtraArgs: '',
      webServerUsername: 'administrator',
      MaxRetry: '2',
      TOLERANCE: '0.15',
      tester: 'mstr',
    })
  })

  it('reads a summarized jobJson parameters map', () => {
    const parsed = parseFailedBuild({
      jobJson: {
        parameters: {
          Branch: 'm2021',
          ConfigFile: 'GlobalSearchFilter.config.xml',
          ExtraArgs: '',
          webServerUsername: 'admin',
          MaxRetry: '1',
          TOLERANCE: '0',
        },
      },
    })
    expect(parsed.parameters.Branch).toBe('m2021')
    expect(parsed.parameters.ConfigFile).toBe('GlobalSearchFilter.config.xml')
    expect(parsed.parameters.ExtraArgs).toBe('')
  })

  it('returns empty collections and null URLs when console text is missing', () => {
    const parsed = parseFailedBuild({})
    expect(parsed.parameters).toEqual({})
    expect(parsed.baseUrl).toBe(null)
    expect(parsed.testerUsername).toBe(null)
    expect(parsed.failedTcs).toEqual([])
    expect(parsed.spectreUrls).toEqual([])
    expect(parsed.assertionLines).toEqual([])
  })

  it('uses the last Failed test cases line after a retry', () => {
    const parsed = parseFailedBuild({
      consoleText: [
        'Failed test cases: TC00001',
        '--- Failed Summary ---',
        'Failed test cases: TC73977,TC73978',
      ].join('\n'),
    })
    expect(parsed.failedTcs).toEqual(['TC73977', 'TC73978'])
  })

  it('collects Failed: lines only under Failed Detail', () => {
    const parsed = parseFailedBuild({
      consoleText: [
        'Failed: ignored because this is before Failed Detail',
        '--- Failed Detail ---',
        'Failed: expected folder filter chip to be selected',
        '--- Something Else ---',
        'Failed: ignored after the section',
      ].join('\n'),
    })
    expect(parsed.assertionLines).toEqual([
      'Failed: expected folder filter chip to be selected',
    ])
  })
})
