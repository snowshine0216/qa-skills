import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJsonFile, captureOrchestratorUsage, backfillOrchestratorUsageSidecars } from './orchestratorUsage.mjs'
import { loadExpectedUsageKeys } from './expectedUsageKeys.mjs'
import { addUsageToTotals, emptyUsageTotals, totalsFromUsageJson } from './usageRecord.mjs'
import { backfillMissingUsageSidecars } from './unitUsageBackfill.mjs'

export { backfillOrchestratorUsageSidecars }
export { planUsageBackfill, buildBackfillSidecar, backfillMissingUsageSidecars } from './unitUsageBackfill.mjs'

const SCOPE_SUBAGENT_AGGREGATE = 'subagent_aggregate'
const SCOPE_NOT_REPORTED = 'not_reported'

function emptyTotals() {
  return emptyUsageTotals('not_reported')
}

export function runLevelTokensSource(sources) {
  if (sources.size === 0) return 'not_reported'
  if (sources.size === 1 && sources.has('estimated_chars_div_4')) return 'estimated'
  if ([...sources].every(s => s === 'estimator_skipped' || s === 'not_reported')) return 'not_reported'
  if ([...sources].every(s => s === 'estimated_backfill')) return 'estimated_backfill'
  return 'mixed'
}

async function collectJsonSidecars(runDir) {
  const out = []
  for (const [containerKind, container] of [
    ['object', 'objects'], ['scenario', 'scenarios'], ['auxiliary', 'auxiliary'],
  ]) {
    const root = join(runDir, container)
    const dirs = await readdir(root).catch(() => [])
    for (const id of dirs) {
      const usage = await readJsonFile(join(root, id, 'usage.json'), null)
      if (usage) out.push({ key: `${containerKind}:${id}`, usage })
    }
  }
  const testDataDir = join(runDir, 'test-data')
  const testDataFiles = await readdir(testDataDir).catch(() => [])
  for (const name of testDataFiles) {
    if (!name.endsWith('.usage.json')) continue
    const usage = await readJsonFile(join(testDataDir, name), null)
    if (usage) out.push({ key: `standalone:${name.replace(/\.usage\.json$/, '')}`, usage })
  }
  return out
}

function coverageStatus(capturedKeys, missingKeys) {
  if (capturedKeys.length === 0) return SCOPE_NOT_REPORTED
  if (missingKeys.length === 0) return 'complete'
  return 'partial'
}

function breakdownStatus(tokensSource, capturedCount) {
  if (tokensSource === 'estimated') return 'estimated_total_and_io'
  return capturedCount === 0 ? SCOPE_NOT_REPORTED : 'total_only'
}

export async function aggregateRunUsage({ runDir }) {
  const { expectedKeys, notApplicableKeys } = await loadExpectedUsageKeys(runDir)
  await backfillMissingUsageSidecars({ runDir, expectedKeys })
  await backfillOrchestratorUsageSidecars({ runDir })

  let totals = emptyTotals()
  const capturedKeys = []
  const missingKeys = []
  const sidecarSources = new Set()
  for (const { key, usage } of await collectJsonSidecars(runDir)) {
    const t = totalsFromUsageJson(usage)
    totals = addUsageToTotals(totals, t)
    sidecarSources.add(t.tokens_source)
    capturedKeys.push(key)
  }

  const seen = new Set(capturedKeys)
  for (const key of expectedKeys) {
    if (!seen.has(key)) missingKeys.push(key)
  }

  const orchestrator = await captureOrchestratorUsage(runDir)
  capturedKeys.push(...orchestrator.capturedKeys)
  missingKeys.push(...orchestrator.missingKeys)
  totals = addUsageToTotals(totals, orchestrator)
  for (const source of orchestrator.sources) sidecarSources.add(source)

  totals.tokens_source = runLevelTokensSource(sidecarSources)
  if (orchestrator.addedTokens && totals.tokens_source === 'estimated') {
    totals.tokens_source = 'mixed'
  }

  return {
    canonical: {
      requested: true,
      captured_keys: capturedKeys.sort(),
      missing_keys: missingKeys.sort(),
      not_applicable_keys: [...notApplicableKeys].sort(),
      coverage_status: coverageStatus(capturedKeys, missingKeys),
      breakdown_status: breakdownStatus(totals.tokens_source, capturedKeys.length),
      totals,
      source: SCOPE_SUBAGENT_AGGREGATE,
    },
  }
}
