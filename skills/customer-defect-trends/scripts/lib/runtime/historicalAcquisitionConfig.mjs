import { readFileSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { mergeConfig, loadDotenv } from '../../../../../lib/env.mjs'
import { resolveConfluenceReadConfig } from '../../../../../lib/confluence/read-config.mjs'
import { isManagedCheckout } from '../../../../../lib/run-trace/managedCheckout.mjs'
import { canonicalJson } from '../classification/digest.mjs'
import { sha256Hex } from '../evidence/identity.mjs'

export const HISTORICAL_BUDGET_SCHEMA = 'customer-defect-trends-case-acquisition-budget/v2'
export const HISTORICAL_MANIFEST_SCHEMA = 'customer-defect-trends-historical-source-manifest/v1'
const FAMILIES = Object.freeze([
  'confluence-page', 'portal-plan', 'xmind-attachment', 'planner-plan', 'execution-source',
])
const NUMBERS = Object.freeze([
  'requestCeiling', 'elapsedMs', 'concurrency', 'retryCeiling',
  'singleRequestTimeoutMs', 'requestReservation', 'maxRedirects',
])
const fail = (message) => { throw new Error(message) }

function isLoopback(origin) {
  try {
    const host = new URL(origin).hostname
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]'
  } catch {
    return false
  }
}

function underRoot(root, path) {
  const rel = relative(resolve(root), resolve(path))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function assertFamilies(sourceManifest) {
  if (sourceManifest?.schemaVersion !== HISTORICAL_MANIFEST_SCHEMA) fail('invalid source manifest schema')
  const cases = sourceManifest.cases ?? []
  for (const row of cases) {
    const names = (row.sourceFamilies ?? []).map((item) => item.family)
    if (FAMILIES.some((family) => !names.includes(family))) {
      fail(`unmapped sourceFamilies for ${row.caseKey}`)
    }
  }
}

function assertRoots(historical) {
  const roots = [
    historical.roots.plannerRoot, historical.roots.captureRoot,
    ...((historical.roots.executionRoots ?? [])),
  ]
  if (historical.runtimeMode === 'fixture') {
    if (typeof historical.fixtureRoot !== 'string' || !isAbsolute(historical.fixtureRoot)) {
      fail('fixtureRoot must be an absolute path')
    }
    if (!roots.every((path) => underRoot(historical.fixtureRoot, path))) {
      fail('fixture roots must stay under fixtureRoot')
    }
    if (!isLoopback(historical.confluence.allowedOrigin)) fail('fixture confluence origin must be loopback')
    if (!(historical.portal.allowedOrigins ?? []).every(isLoopback)) fail('fixture portal origins must be loopback')
    return
  }
  if (historical.fixtureRoot != null) fail('production fixtureRoot must be null')
  const primary = historical.roots.primaryOutputRoot
  for (const path of roots) {
    if (isManagedCheckout(path)) fail('managed-clone roots are not a production data root')
    if (primary && !underRoot(primary, path) && isManagedCheckout(path)) fail('managed checkout')
  }
}

export function validateHistoricalAcquisitionConfig({ budget, sourceManifest } = {}) {
  if (budget?.schemaVersion !== HISTORICAL_BUDGET_SCHEMA || budget.mode !== 'historical-tests') {
    fail('invalid acquisition budget schema')
  }
  if (budget.concurrency !== 1) fail('concurrency must be 1')
  for (const field of NUMBERS) {
    if (!Number.isFinite(budget[field])) fail(`budget.${field} must be numeric`)
  }
  const historical = budget.historical
  const bytes = readFileSync(historical.sourceManifestPath)
  if (sha256Hex(bytes) !== historical.sourceManifestDigest) fail('sourceManifestDigest mismatch')
  const parsed = sourceManifest ?? JSON.parse(bytes.toString('utf8'))
  assertFamilies(parsed)
  assertRoots(historical)
  return budget
}

export function resolveHistoricalRuntime({ budget, env = process.env } = {}) {
  const historical = budget.historical
  if (historical.runtimeMode === 'fixture') {
    return {
      confluenceConfig: {
        origin: 'fixture', baseUrl: historical.confluence.allowedOrigin,
        apiPath: '/wiki/rest/api', authType: 'basic',
        email: 'qa@example.invalid', token: 'fixture',
      },
    }
  }
  const envConfig = mergeConfig(env, loadDotenv())
  const confluenceConfig = resolveConfluenceReadConfig({
    envConfig, profileName: historical.confluence.profileName,
    cliConfigPath: historical.confluence.cliConfigPath,
  })
  const origin = new URL(confluenceConfig.baseUrl).origin
  if (origin !== historical.confluence.allowedOrigin) fail('confluence origin mismatch')
  return { confluenceConfig }
}

export function buildHistoricalManifest({ budget, sourceManifest, runId, keys }) {
  return {
    schemaVersion: 'customer-defect-trends-case-acquisition-manifest/v2',
    runId, keys: [...keys],
    sourceFamilies: (sourceManifest.cases ?? []).flatMap((row) => row.sourceFamilies ?? []),
    budgetDigest: sha256Hex(canonicalJson(budget)),
    sourceManifestDigest: budget.historical.sourceManifestDigest,
    expectedContext: budget.historical.expectedContext ?? null,
  }
}
