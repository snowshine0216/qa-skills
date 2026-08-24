import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { collectLocaleArtifacts } from '../../lib/full-report/artifacts.mjs'

function validation(checkCount, prefix) {
  return {
    passed: true,
    checks: Array.from({ length: checkCount }, (_, index) => ({
      name: `${prefix} check ${index + 1}`,
      passed: true,
      detail: `${prefix} reason ${index + 1}`,
    })),
    findings: [],
  }
}

function writeLocale(runDir, locale, checkCount, prefix, files = ['report.md', 'validation.json']) {
  const localeDir = join(runDir, locale)
  mkdirSync(localeDir, { recursive: true })
  if (files.includes('report.md')) writeFileSync(join(localeDir, 'report.md'), `# ${prefix} ${locale}\n`)
  if (files.includes('validation.json')) {
    writeFileSync(join(localeDir, 'validation.json'), JSON.stringify(validation(checkCount, prefix)))
  }
}

function fixtureRuns() {
  const root = mkdtempSync(join(tmpdir(), 'locale-full-artifacts-'))
  const scenario1Run = join(root, 'scenario1')
  const scenario2Run = join(root, 'scenario2')
  mkdirSync(scenario1Run)
  mkdirSync(scenario2Run)
  return { scenario1Run, scenario2Run }
}

describe('collectLocaleArtifacts', () => {
  it('returns the sorted intersection of locale directories', () => {
    const runs = fixtureRuns()
    for (const locale of ['zh-CN', 'fr-BE', 'ca-ES']) writeLocale(runs.scenario1Run, locale, 14, 'S1')
    for (const locale of ['mt-MT', 'ca-ES', 'fr-BE']) writeLocale(runs.scenario2Run, locale, 34, 'S2')

    const artifacts = collectLocaleArtifacts(runs)

    expect(artifacts.map(item => item.locale)).toEqual(['ca-ES', 'fr-BE'])
    expect(artifacts[0].scenario1.validation.checks).toHaveLength(14)
    expect(artifacts[0].scenario2.validation.checks).toHaveLength(34)
    expect(artifacts[0].scenario1.reportPath).toBe(join(runs.scenario1Run, 'ca-ES', 'report.md'))
  })

  it('rejects a missing report or validation artifact in the intersection', () => {
    const runs = fixtureRuns()
    writeLocale(runs.scenario1Run, 'en-US', 14, 'S1')
    writeLocale(runs.scenario2Run, 'en-US', 34, 'S2', ['validation.json'])

    expect(() => collectLocaleArtifacts(runs)).toThrow(
      `Missing Scenario 2 report for en-US: ${join(runs.scenario2Run, 'en-US', 'report.md')}`,
    )
  })

  it.each([
    ['Scenario 1', 13, 34, 14],
    ['Scenario 2', 14, 33, 34],
  ])('enforces the 48-check contract when %s has the wrong count', (scenario, s1Count, s2Count, expected) => {
    const runs = fixtureRuns()
    writeLocale(runs.scenario1Run, 'en-US', s1Count, 'S1')
    writeLocale(runs.scenario2Run, 'en-US', s2Count, 'S2')

    expect(() => collectLocaleArtifacts(runs)).toThrow(
      `${scenario} validation for en-US must contain exactly ${expected} checks`,
    )
  })

  it('rejects runs with no locale intersection', () => {
    const runs = fixtureRuns()
    writeLocale(runs.scenario1Run, 'en-US', 14, 'S1')
    writeLocale(runs.scenario2Run, 'fr-BE', 34, 'S2')

    expect(() => collectLocaleArtifacts(runs)).toThrow('No locale directories are shared')
  })
})
