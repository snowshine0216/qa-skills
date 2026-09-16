import { isAbsolute, resolve } from 'node:path'
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { resolveConfluenceReadConfig } from '../../../../../lib/confluence/read-config.mjs'

export const SOURCE_ATTEMPT_SCHEMA = 'cdt-stage5-source-attempt-proposal/v1'
export const HISTORICAL_MANIFEST_SHA = '7fabeb826c5afb50e91d9d39efc4bba4e3e3b78fbf4bbe3f9d82dfd2c9e1acd1'
const listed = (value) => (Array.isArray(value) ? value : [])

export function parseMetricAcquisitionArgv(argv = []) {
  const values = { dryRun: false }
  for (let index = 0; index < argv.length;) {
    const flag = argv[index]
    if (flag === '--dry-run') {
      values.dryRun = true
      index += 1
      continue
    }
    if (!flag?.startsWith('--') || values[flag] != null || argv[index + 1] == null) return null
    values[flag] = argv[index + 1]
    index += 2
  }
  if (!values['--manifest'] || !values['--output-root']) return null
  return {
    manifestPath: resolve(values['--manifest']),
    outputRoot: resolve(values['--output-root']),
    dryRun: values.dryRun === true,
  }
}

export function validateMetricAcquisitionConfig(manifest = {}) {
  if (manifest?.schemaVersion !== SOURCE_ATTEMPT_SCHEMA) {
    return { valid: false, issues: [{ code: 'INVALID_MANIFEST_SCHEMA', expected: SOURCE_ATTEMPT_SCHEMA, actual: manifest?.schemaVersion }] }
  }
  if (listed(manifest.localReplay).length === 0 && listed(manifest.remoteQueries).length === 0) {
    return { valid: false, issues: [{ code: 'INVALID_MANIFEST_SCOPE', expected: 'localReplay or remoteQueries', actual: manifest }] }
  }
  const concurrency = manifest.remoteEstimate?.concurrency ?? 1
  if (concurrency !== 1) {
    return { valid: false, issues: [{ code: 'INVALID_CONCURRENCY', expected: 1, actual: concurrency }] }
  }
  return { valid: true, issues: [] }
}

export function allowlistedPaths(manifest = {}) {
  return [...new Set([
    ...listed(manifest.localReplay).map((row) => row.path).filter(Boolean),
    ...listed(manifest.remoteQueries).map((row) => row.versionSelection?.cutoffInput?.path).filter(Boolean),
  ])]
}

export function declaredPathnames(manifest = {}) {
  return [...new Set(listed(manifest.remoteQueries).flatMap((row) => [
    row.history?.path, row.body?.path,
  ].filter(Boolean)))]
}

export function resolveMetricAcquisitionSecrets({
  env = process.env, confluenceConfig, dryRun = false, loadEnv = loadDotenv, merge = mergeConfig,
  resolveConfig = resolveConfluenceReadConfig,
} = {}) {
  if (confluenceConfig) return { confluenceConfig }
  if (dryRun) return { confluenceConfig: null }
  const envConfig = merge(env, loadEnv())
  return { confluenceConfig: resolveConfig({ envConfig }) }
}

export function acquisitionLimits(manifest = {}) {
  const remote = manifest.remoteEstimate ?? {}
  const local = manifest.localLimits ?? {}
  return {
    maxRequests: remote.maxRequests ?? 12,
    maxElapsedMs: remote.maxElapsedMs ?? 180000,
    singleRequestTimeoutMs: remote.singleRequestTimeoutMs ?? 15000,
    maxFiles: local.maxFiles ?? 36,
    maxFileBytes: local.maxFileBytes ?? 8388608,
    retryCeiling: remote.transientRetriesPerRequest ?? 1,
    maxRedirects: remote.maxRedirects ?? 0,
  }
}

export function isAbsoluteOutput(path) {
  return typeof path === 'string' && isAbsolute(path)
}
