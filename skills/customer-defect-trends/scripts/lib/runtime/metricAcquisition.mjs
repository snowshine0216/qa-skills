import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { acquisitionLimits, allowlistedPaths, declaredPathnames, parseMetricAcquisitionArgv, resolveMetricAcquisitionSecrets, validateMetricAcquisitionConfig } from './metricAcquisitionConfig.mjs'
import { createMetricAcquisitionBudget } from './metricAcquisitionBudget.mjs'
import { replayLocalFiles } from './metricAcquisitionLocal.mjs'
import { acquireConfluencePages } from './metricAcquisitionRemote.mjs'
import { writeAcquisitionOutputs } from './metricAcquisitionOutput.mjs'

const ADAPTERS = Object.freeze(['getPageVersionContent', 'listPageVersions', 'readFile'])

const clockNow = () => ({ startedAt: new Date().toISOString(), finishedAt: new Date().toISOString() })

function guardedReadFile(allowlist, readFileImpl) {
  const allowed = new Set(allowlist)
  return async (path) => {
    if (!allowed.has(path)) throw new Error('path-not-allowlisted')
    return readFileImpl(path)
  }
}

export async function runMetricAcquisition({
  manifest, manifestPath, outputRoot, dryRun = false, fetchImpl, readFile: readFileImpl = readFile,
  confluenceConfig, now = Date.now, clock = clockNow(),
} = {}) {
  const validated = validateMetricAcquisitionConfig(manifest)
  if (!validated.valid) return { exitCode: 2, issues: validated.issues, receipts: [], budget: { transportCount: 0, charges: [] }, trace: [] }
  const limits = acquisitionLimits(manifest)
  const trace = []
  const budget = createMetricAcquisitionBudget({ limits, now, trace })
  const sources = []
  if (dryRun) {
    await writeAcquisitionOutputs({
      outputRoot, receipts: [], sources, budget: budget.snapshot(), dryRun: true, manifest,
    })
    return {
      exitCode: 0, receipts: [], budget: budget.snapshot(), trace, adaptersUsed: [...ADAPTERS],
    }
  }
  const reader = guardedReadFile(allowlistedPaths(manifest), readFileImpl)
  const local = await replayLocalFiles({
    localReplay: manifest.localReplay, readFile: reader, budget, clock, maxFileBytes: limits.maxFileBytes, sources,
  })
  const chargedFetch = budget.wrapFetch(fetchImpl ?? fetch, { declaredPathnames: declaredPathnames(manifest) })
  let remote = []
  try {
    remote = confluenceConfig
      ? await acquireConfluencePages({ pages: manifest.remoteQueries, config: confluenceConfig, fetchImpl: chargedFetch, clock, readFile: reader, sources })
      : []
  } catch (error) {
    await writeAcquisitionOutputs({
      outputRoot, receipts: local, sources, budget: budget.snapshot(), manifest,
    })
    return { exitCode: 3, issues: [{ code: 'PROVIDER_FAILURE', actual: error?.message ?? String(error) }], receipts: local, budget: budget.snapshot(), trace, adaptersUsed: [...ADAPTERS] }
  }
  const receipts = [...local, ...remote]
  await writeAcquisitionOutputs({ outputRoot, receipts, sources, budget: budget.snapshot(), manifest })
  return {
    exitCode: 0, receipts, budget: budget.snapshot(), trace, adaptersUsed: [...ADAPTERS],
  }
}

export async function runMetricAcquisitionCli({
  argv = process.argv.slice(2), fetchImpl, confluenceConfig, env = process.env, now, clock,
} = {}) {
  const parsed = parseMetricAcquisitionArgv(argv)
  if (!parsed) return { exitCode: 2, issues: [{ code: 'INVALID_ACQUISITION_INVOCATION' }] }
  let manifest
  try {
    manifest = JSON.parse(readFileSync(parsed.manifestPath, 'utf8'))
  } catch (error) {
    return { exitCode: 2, issues: [{ code: 'INVALID_MANIFEST', actual: error?.message ?? String(error) }] }
  }
  const secrets = resolveMetricAcquisitionSecrets({ env, confluenceConfig, dryRun: parsed.dryRun })
  return runMetricAcquisition({
    manifest, manifestPath: parsed.manifestPath, outputRoot: parsed.outputRoot, dryRun: parsed.dryRun,
    fetchImpl, confluenceConfig: secrets.confluenceConfig, now, clock,
  })
}
