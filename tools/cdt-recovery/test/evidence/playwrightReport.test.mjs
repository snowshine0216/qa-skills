import { describe, expect, test } from 'vitest'
import { projectPlaywrightResults } from '../../scripts/lib/evidence/playwrightReport.mjs'

const ids = [
  'S0-PERSISTED-SOURCE@recovery-desktop',
  'S0-REFERENCE-PARITY@recovery-desktop',
  'S0-PERSISTED-SOURCE@recovery-mobile',
  'S0-REFERENCE-PARITY@recovery-mobile',
]

const testResult = (projectName, marker) => ({
  projectName,
  results: [{ status: 'failed', marker: `${marker}-retry` }, { status: 'passed', marker }],
})

const report = () => ({
  suites: [{
    title: 'stage0.spec.mjs',
    specs: [
      { title: 'S0-PERSISTED-SOURCE', tests: [
        testResult('recovery-mobile', 'persisted-mobile'),
        testResult('recovery-desktop', 'persisted-desktop'),
      ] },
      { title: 'S0-REFERENCE-PARITY', tests: [
        testResult('recovery-desktop', 'reference-desktop'),
        testResult('recovery-mobile', 'reference-mobile'),
      ] },
    ],
  }],
})

describe('projectPlaywrightResults', () => {
  test('projects every configured journey and project from the real Playwright JSON shape', () => {
    expect(projectPlaywrightResults({ report: report(), expectedIds: ids })).toEqual([
      { id: ids[0], title: 'S0-PERSISTED-SOURCE', projectName: 'recovery-desktop', result: expect.objectContaining({ marker: 'persisted-desktop' }) },
      { id: ids[1], title: 'S0-REFERENCE-PARITY', projectName: 'recovery-desktop', result: expect.objectContaining({ marker: 'reference-desktop' }) },
      { id: ids[2], title: 'S0-PERSISTED-SOURCE', projectName: 'recovery-mobile', result: expect.objectContaining({ marker: 'persisted-mobile' }) },
      { id: ids[3], title: 'S0-REFERENCE-PARITY', projectName: 'recovery-mobile', result: expect.objectContaining({ marker: 'reference-mobile' }) },
    ])
  })

  test.each([
    ['missing', value => ({ ...value, suites: [{ ...value.suites[0], specs: value.suites[0].specs.slice(0, 1) }] })],
    ['duplicate', value => ({ ...value, suites: [...value.suites, value.suites[0]] })],
    ['unexpected', value => ({ ...value, suites: [{ ...value.suites[0], specs: [...value.suites[0].specs,
      { title: 'S0-OTHER', tests: [testResult('recovery-desktop', 'other')] }] }] })],
  ])('rejects %s journey/project results', (_label, alter) => {
    expect(() => projectPlaywrightResults({ report: alter(report()), expectedIds: ids })).toThrow(/Playwright result set mismatch/)
  })
})
