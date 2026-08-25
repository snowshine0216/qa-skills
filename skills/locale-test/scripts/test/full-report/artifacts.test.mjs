import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { collectLocaleArtifacts } from '../../lib/full-report/artifacts.mjs'
import {
  SCENARIO1_VALIDATION_CHECK_NAMES,
  SCENARIO2_VALIDATION_CHECK_NAMES,
} from '../../lib/contracts/locale-validation.mjs'

const scenario1CheckNames = SCENARIO1_VALIDATION_CHECK_NAMES
const scenario2CheckNames = SCENARIO2_VALIDATION_CHECK_NAMES

function validation(checkNames, prefix) {
  return {
    passed: true,
    checks: checkNames.map((name, index) => ({
      name,
      passed: true,
      detail: `${prefix} reason ${index + 1}`,
    })),
    findings: [],
  }
}

function writeLocale(runDir, locale, checkNames, prefix, files = ['report.md', 'validation.json'], artifact) {
  const localeDir = join(runDir, locale)
  mkdirSync(localeDir, { recursive: true })
  if (files.includes('report.md')) writeFileSync(join(localeDir, 'report.md'), `# ${prefix} ${locale}\n`)
  if (files.includes('validation.json')) {
    writeFileSync(join(localeDir, 'validation.json'), JSON.stringify(artifact ?? validation(checkNames, prefix)))
  }
}

function writeValidLocalePair(runs, locale = 'en-US') {
  writeLocale(runs.scenario1Run, locale, scenario1CheckNames, 'S1')
  writeLocale(runs.scenario2Run, locale, scenario2CheckNames, 'S2')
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
    for (const locale of ['zh-CN', 'fr-BE', 'ca-ES']) writeLocale(runs.scenario1Run, locale, scenario1CheckNames, 'S1')
    for (const locale of ['mt-MT', 'ca-ES', 'fr-BE']) writeLocale(runs.scenario2Run, locale, scenario2CheckNames, 'S2')

    const artifacts = collectLocaleArtifacts(runs)

    expect(artifacts.map(item => item.locale)).toEqual(['ca-ES', 'fr-BE'])
    expect(artifacts[0].scenario1.validation.checks).toHaveLength(14)
    expect(artifacts[0].scenario2.validation.checks).toHaveLength(34)
    expect(artifacts[0].scenario1.reportPath).toBe(join(runs.scenario1Run, 'ca-ES', 'report.md'))
  })

  it('rejects a missing report or validation artifact in the intersection', () => {
    const runs = fixtureRuns()
    writeLocale(runs.scenario1Run, 'en-US', scenario1CheckNames, 'S1')
    writeLocale(runs.scenario2Run, 'en-US', scenario2CheckNames, 'S2', ['validation.json'])

    expect(() => collectLocaleArtifacts(runs)).toThrow(
      `Missing Scenario 2 report for en-US: ${join(runs.scenario2Run, 'en-US', 'report.md')}`,
    )
  })

  it.each([
    ['Scenario 1', 13, 34, 14],
    ['Scenario 2', 14, 33, 34],
  ])('enforces the 48-check contract when %s has the wrong count', (scenario, s1Count, s2Count, expected) => {
    const runs = fixtureRuns()
    writeLocale(runs.scenario1Run, 'en-US', scenario1CheckNames.slice(0, s1Count), 'S1')
    writeLocale(runs.scenario2Run, 'en-US', scenario2CheckNames.slice(0, s2Count), 'S2')

    expect(() => collectLocaleArtifacts(runs)).toThrow(
      `${scenario} validation for en-US must contain exactly ${expected} checks`,
    )
  })

  it('rejects runs with no locale intersection', () => {
    const runs = fixtureRuns()
    writeLocale(runs.scenario1Run, 'en-US', scenario1CheckNames, 'S1')
    writeLocale(runs.scenario2Run, 'fr-BE', scenario2CheckNames, 'S2')

    expect(() => collectLocaleArtifacts(runs)).toThrow('No locale directories are shared')
  })

  it.each([
    ['a duplicate check name', names => names.with(1, names[0]), 2],
    ['a renamed check', names => names.with(1, 'Unexpected renamed check'), 2],
    ['checks in the wrong order', names => names.with(0, names[1]).with(1, names[0]), 1],
  ])('rejects Scenario 2 validation with %s despite the correct length', (_, mutateNames, expectedIndex) => {
    const runs = fixtureRuns()
    writeValidLocalePair(runs)
    const invalid = validation(mutateNames(scenario2CheckNames), 'S2')
    writeLocale(runs.scenario2Run, 'en-US', scenario2CheckNames, 'S2', undefined, invalid)

    expect(() => collectLocaleArtifacts(runs)).toThrow(`Scenario 2 validation for en-US check ${expectedIndex} must be named`)
  })

  it('rejects a non-boolean passed value', () => {
    const runs = fixtureRuns()
    writeValidLocalePair(runs)
    const valid = validation(scenario2CheckNames, 'S2')
    const invalid = { ...valid, checks: valid.checks.with(0, { ...valid.checks[0], passed: 'true' }) }
    writeLocale(runs.scenario2Run, 'en-US', scenario2CheckNames, 'S2', undefined, invalid)

    expect(() => collectLocaleArtifacts(runs)).toThrow('Scenario 2 validation for en-US check 1 passed must be a boolean')
  })

  it('rejects the Scenario 1 legacy status field in Scenario 2', () => {
    const runs = fixtureRuns()
    writeValidLocalePair(runs)
    const valid = validation(scenario2CheckNames, 'S2')
    const invalid = { ...valid, checks: valid.checks.with(0, { ...valid.checks[0], status: 'passed' }) }
    writeLocale(runs.scenario2Run, 'en-US', scenario2CheckNames, 'S2', undefined, invalid)

    expect(() => collectLocaleArtifacts(runs)).toThrow('Scenario 2 validation for en-US check 1 status is not supported')
  })

  it('accepts and normalizes the Scenario 1 passed/failed legacy status shape', () => {
    const runs = fixtureRuns()
    const legacy = {
      passed: false,
      checks: validation(scenario1CheckNames, 'S1').checks.map((check, index) => ({
        name: check.name,
        status: index === 0 ? 'failed' : 'passed',
        detail: check.detail,
      })),
      findings: ['Prompt 3 failed'],
    }
    writeLocale(runs.scenario1Run, 'en-US', scenario1CheckNames, 'S1', undefined, legacy)
    writeLocale(runs.scenario2Run, 'en-US', scenario2CheckNames, 'S2')

    const [artifact] = collectLocaleArtifacts(runs)

    expect(artifact.scenario1.validation.checks[0]).toMatchObject({ passed: false })
    expect(artifact.scenario1.validation.checks[0]).not.toHaveProperty('status')
    expect(artifact.scenario1.validation.checks[1]).toMatchObject({ passed: true })
  })

  it('rejects a Scenario 1 legacy status outside passed/failed', () => {
    const runs = fixtureRuns()
    const valid = validation(scenario1CheckNames, 'S1')
    const invalid = {
      ...valid,
      checks: valid.checks.with(0, { name: valid.checks[0].name, status: 'PASS', detail: valid.checks[0].detail }),
    }
    writeLocale(runs.scenario1Run, 'en-US', scenario1CheckNames, 'S1', undefined, invalid)
    writeLocale(runs.scenario2Run, 'en-US', scenario2CheckNames, 'S2')

    expect(() => collectLocaleArtifacts(runs)).toThrow('Scenario 1 validation for en-US check 1 status must be passed or failed')
  })

  it('rejects an empty check detail', () => {
    const runs = fixtureRuns()
    writeValidLocalePair(runs)
    const valid = validation(scenario2CheckNames, 'S2')
    const invalid = { ...valid, checks: valid.checks.with(0, { ...valid.checks[0], detail: '   ' }) }
    writeLocale(runs.scenario2Run, 'en-US', scenario2CheckNames, 'S2', undefined, invalid)

    expect(() => collectLocaleArtifacts(runs)).toThrow('Scenario 2 validation for en-US check 1 detail must be a non-empty string')
  })

  it('rejects findings that are not a string array', () => {
    const runs = fixtureRuns()
    writeValidLocalePair(runs)
    const invalid = { ...validation(scenario2CheckNames, 'S2'), findings: ['valid finding', 42] }
    writeLocale(runs.scenario2Run, 'en-US', scenario2CheckNames, 'S2', undefined, invalid)

    expect(() => collectLocaleArtifacts(runs)).toThrow('Scenario 2 validation for en-US findings must be an array of strings')
  })

  it.each([
    ['true when a check failed', true, false],
    ['false when every check passed', false, true],
  ])('rejects overall passed=%s', (_, overallPassed, firstCheckPassed) => {
    const runs = fixtureRuns()
    writeValidLocalePair(runs)
    const valid = validation(scenario2CheckNames, 'S2')
    const invalid = {
      ...valid,
      passed: overallPassed,
      checks: valid.checks.with(0, { ...valid.checks[0], passed: firstCheckPassed }),
    }
    writeLocale(runs.scenario2Run, 'en-US', scenario2CheckNames, 'S2', undefined, invalid)

    expect(() => collectLocaleArtifacts(runs)).toThrow('Scenario 2 validation for en-US passed must equal whether every check passed')
  })
})
