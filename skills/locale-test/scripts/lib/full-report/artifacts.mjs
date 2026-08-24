import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  LOCALE_VALIDATION_SCENARIOS,
  normalizeLocaleValidationArtifact,
} from '../contracts/locale-validation.mjs'

function assertRunDirectory(path, label) {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new Error(`${label} must be an existing directory: ${path}`)
  }
}

function localeDirectories(runDir) {
  return readdirSync(runDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
}

function assertArtifact(path, description) {
  if (!existsSync(path) || !statSync(path).isFile()) throw new Error(`Missing ${description}: ${path}`)
}

function readValidation(path, locale, scenario, contract) {
  const validation = JSON.parse(readFileSync(path, 'utf8'))
  return normalizeLocaleValidationArtifact({
    validation,
    scenario,
    description: `${contract.label} validation for ${locale}`,
  })
}

function scenarioArtifacts(runDir, locale, scenario) {
  const contract = LOCALE_VALIDATION_SCENARIOS[scenario]
  const reportPath = join(runDir, locale, 'report.md')
  const validationPath = join(runDir, locale, 'validation.json')
  assertArtifact(reportPath, `${contract.label} report for ${locale}`)
  assertArtifact(validationPath, `${contract.label} validation for ${locale}`)
  return {
    reportPath,
    validationPath,
    validation: readValidation(validationPath, locale, scenario, contract),
  }
}

export function collectLocaleArtifacts({ scenario1Run, scenario2Run }) {
  assertRunDirectory(scenario1Run, '--scenario1-run')
  assertRunDirectory(scenario2Run, '--scenario2-run')
  const scenario2Locales = new Set(localeDirectories(scenario2Run))
  const locales = localeDirectories(scenario1Run)
    .filter(locale => scenario2Locales.has(locale))
    .sort((left, right) => left.localeCompare(right, 'en'))
  if (locales.length === 0) throw new Error('No locale directories are shared by the Scenario 1 and Scenario 2 runs')
  return locales.map(locale => ({
    locale,
    scenario1: scenarioArtifacts(scenario1Run, locale, 'scenario1'),
    scenario2: scenarioArtifacts(scenario2Run, locale, 'scenario2'),
  }))
}
