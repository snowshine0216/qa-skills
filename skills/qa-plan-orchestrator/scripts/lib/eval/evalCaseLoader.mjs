// Case-definition loading and validation (Batch 4 extraction from run-eval-orchestrator.mjs).
//
// Resolves canonical phase-matrix cases (or a --cases JSON file) to absolute fixture/expected
// paths and validates they exist before any subprocess is dispatched. Falls back to the
// legacy eval when the canonical fixtures aren't available yet for a given case.
import { readFile, readdir, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { buildPhaseCases } from '../../../benchmarks/qa-plan-v2/lib/phaseMatrix.mjs'
import { isPresentString, REPO_ROOT, LEGACY_CASES_PATH } from './evalOrchestratorPaths.mjs'

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

async function readOptionalJson(path) {
  try {
    return await readJson(path)
  } catch {
    return null
  }
}

function resolveCaseDef(caseDef) {
  return {
    ...caseDef,
    ...(isPresentString(caseDef.fixture) ? { fixture: resolve(REPO_ROOT, caseDef.fixture) } : {}),
    ...(isPresentString(caseDef.expectedDir) ? { expectedDir: resolve(REPO_ROOT, caseDef.expectedDir) } : {}),
    ...(isPresentString(caseDef.golden) ? { golden: resolve(REPO_ROOT, caseDef.golden) } : {}),
  }
}

async function assertNonEmptyDirectory(path, label) {
  let info
  try {
    info = await stat(path)
  } catch {
    throw new Error(`${label} not found: ${path}`)
  }
  if (!info.isDirectory()) throw new Error(`${label} is not a directory: ${path}`)
  const entries = await readdir(path)
  if (entries.length === 0) throw new Error(`${label} is empty: ${path}`)
}

async function assertNonEmptyFile(path, label) {
  let info
  try {
    info = await stat(path)
  } catch {
    throw new Error(`${label} not found: ${path}`)
  }
  if (!info.isFile()) throw new Error(`${label} is not a file: ${path}`)
  if (info.size === 0) throw new Error(`${label} is empty: ${path}`)
}

export async function validateCasePaths(caseDefs) {
  for (const caseDef of caseDefs) {
    await assertNonEmptyDirectory(caseDef.fixture, `fixture for ${caseDef.id}`)
    await assertNonEmptyDirectory(caseDef.expectedDir, `expectedDir for ${caseDef.id}`)
    if (caseDef.golden) {
      await assertNonEmptyFile(caseDef.golden, `golden for ${caseDef.id}`)
    }
  }
}

export async function loadCaseDefs(args = {}, { invocationCwd = process.cwd() } = {}) {
  const loaded = args.cases
    ? await readJson(resolve(invocationCwd, args.cases)).then((raw) => Array.isArray(raw) ? raw : raw.cases ?? [])
    : buildPhaseCases()
  const filtered = loaded.filter((caseDef) => !args.case || caseDef.id === args.case)
  if (filtered.length === 0) {
    throw new Error(`No cases found${args.case ? ` matching --case ${args.case}` : ''}`)
  }
  return filtered.map(resolveCaseDef)
}

export function isLegacyCaseSet(caseDefs = []) {
  return caseDefs.some((caseDef) => !isPresentString(caseDef.phaseId) || !isPresentString(caseDef.expectedDir))
}

export async function loadLegacyCaseIds(legacyCasesPath = LEGACY_CASES_PATH) {
  const raw = await readJson(legacyCasesPath)
  const cases = Array.isArray(raw) ? raw : raw.cases ?? []
  return cases
    .map((caseDef) => caseDef.id ?? caseDef.feature_id)
    .filter((caseId) => isPresentString(caseId))
}

export function shouldUseLegacyEvalFallback(args = {}, error, legacyCaseIds = []) {
  if (args.cases) return false
  const message = String(error?.message || error || '')
  const missingCanonicalFixtures = /(?:fixture|expectedDir|golden) for .* (?:not found|is empty|is not a directory|is not a file)/.test(message)
  const missingCase = /No cases found matching --case/.test(message)
  if (!missingCanonicalFixtures && !missingCase) return false
  if (!args.case) return true
  return legacyCaseIds.includes(args.case)
}
