import { readFile, readdir, access } from 'node:fs/promises'
import { join } from 'node:path'
import { estimateTokensFromText, estimateUsdCost } from './usageEstimator.mjs'
import { resolveUsageTiming } from './usageTiming.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { defaultWriteSidecar } from './depClassifierUsageBackfill.mjs'
import {
  readJsonFile,
  totalsFromUsageJson,
  captureOrchestratorUsage,
  backfillOrchestratorUsageSidecars,
} from './orchestratorUsage.mjs'

export { backfillOrchestratorUsageSidecars }

const SCOPE_SUBAGENT_AGGREGATE = 'subagent_aggregate'
const SCOPE_NOT_REPORTED = 'not_reported'

function emptyTotals() {
  return {
    total_tokens: 0,
    input_tokens: 0,
    output_tokens: 0,
    tool_uses: 0,
    duration_ms: 0,
    usd_estimate: 0,
    tokens_source: 'not_reported',
  }
}

// Pure: collapse the set of per-sidecar tokens_source labels into a single run-level label.
export function runLevelTokensSource(sources) {
  if (sources.size === 0) return 'not_reported'
  if (sources.size === 1 && sources.has('estimated_chars_div_4')) return 'estimated'
  if ([...sources].every(s => s === 'estimator_skipped' || s === 'not_reported')) return 'not_reported'
  if ([...sources].every(s => s === 'estimated_backfill')) return 'estimated_backfill'
  return 'mixed'
}







async function collectJsonSidecars(runDir) {
  const out = []
  for (const [containerKind, container] of [['object', 'objects'], ['scenario', 'scenarios']]) {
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

async function expectedUnitKeys(runDir) {
  const manifest = await readObjectsManifest(runDir).catch(() => null)
  if (!manifest) return []
  const reuseManifest = await readJsonFile(join(runDir, 'context', 'inventory_reuse_manifest.json'), null)
  const selected = reuseManifest?.status === 'valid' ? (reuseManifest.selected || []) : []
  const normalized = (value) => String(value ?? '').trim().toLowerCase()
  const confirmedReuse = (entry) => entry?.reused_from_inventory === true
    && entry.created === true
    && entry.source === 'inventory'
    && typeof entry.object_id === 'string' && entry.object_id.trim() !== ''
    && typeof entry.folder_path === 'string' && entry.folder_path.trim() !== ''
    && selected.some((row) => row?.decision === 'reuse'
      && normalized(row.name) === normalized(entry.name)
      && normalized(row.object_type) === normalized(entry.object_type)
      && row.object_id === entry.object_id
      && row.folder_path === entry.folder_path)
  const dispatched = (entry) => !confirmedReuse(entry)
  const objectKeys = (manifest.strategy_objects || []).filter(dispatched).map(o => `object:${o.name}`)
  const standaloneKeys = (manifest.standalone_files || []).filter(dispatched).map(f => `standalone:${f.name}`)
  return [...objectKeys, ...standaloneKeys]
}

async function expectedScenarioKeys(runDir) {
  const task = await readJsonFile(join(runDir, 'task.json'), null)
  return (task?.scenarios || []).map(s => `scenario:${s.id}`)
}

// Pure: decide which expected keys need a backfill sidecar written.
// Returns an array of { key, kind, unitId } for each key that:
// - is in expectedKeys
// - is NOT already in existingSidecarKeys
// - has a result on disk (hasResult returns true)
export function planUsageBackfill({ expectedKeys, existingSidecarKeys, hasResult }) {
  return expectedKeys
    .filter(key => !existingSidecarKeys.has(key) && hasResult(key))
    .map(key => {
      const colonIdx = key.indexOf(':')
      const kind = key.slice(0, colonIdx)
      const unitId = key.slice(colonIdx + 1)
      return { key, kind, unitId }
    })
}

async function fileExists(path) {
  try { await access(path); return true } catch { return false }
}

const parseResult = (resultText) => {
  try { return JSON.parse(resultText) } catch { return {} }
}

export function buildBackfillSidecar({ kind, unitId, resultText, meta = {} }) {
  const inputTokens = estimateTokensFromText(resultText)
  const outputTokens = 0
  const { usd } = estimateUsdCost({ inputTokens, outputTokens, model: 'claude-opus-4' })
  const idField = kind === 'scenario' ? 'scenario_id' : 'object_name'
  return {
    [idField]: unitId,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    tool_uses: 0,
    ...resolveUsageTiming(parseResult(resultText), meta),
    usd_estimate: usd,
    tokens_source: 'estimated_backfill',
    rate_source: 'fallback_opus',
  }
}

function containerDirForKey(runDir, kind, unitId) {
  if (kind === 'scenario') return join(runDir, 'scenarios', unitId)
  if (kind === 'object') return join(runDir, 'objects', unitId)
  return join(runDir, 'test-data', unitId)
}

// I/O edge: write missing usage.json sidecars for units that have a committed result but no sidecar.
// Never overwrites an existing usage.json. Only writes if result.json exists (unit actually ran).
// Returns the expected keys so the caller can reuse them without re-reading task.json/objects_to_create.json.
// Best-effort: a per-unit write failure (EACCES/ENOSPC) is swallowed — the sidecar stays missing and is
// counted as a coverage gap, which never breaks aggregation (previously a pure read).
export async function backfillMissingUsageSidecars({ runDir, writeSidecar = defaultWriteSidecar }) {
  const expectedKeys = [
    ...await expectedUnitKeys(runDir),
    ...await expectedScenarioKeys(runDir),
  ]
  if (expectedKeys.length === 0) return expectedKeys

  // Collect which keys already have sidecars on disk
  const existingKeys = new Set()
  for (const { key } of await collectJsonSidecars(runDir)) {
    existingKeys.add(key)
  }

  // Use planUsageBackfill pure planner to get candidates needing sidecars;
  // the predicate keeps only scenario/object keys (standalone has no result.json convention),
  // and the async disk checks below confirm result.json exists and usage.json is still absent.
  const plan = planUsageBackfill({
    expectedKeys,
    existingSidecarKeys: existingKeys,
    hasResult: key => key.startsWith('scenario:') || key.startsWith('object:'),
  })

  for (const { kind, unitId } of plan) {
    const dir = containerDirForKey(runDir, kind, unitId)
    const resultPath = join(dir, 'result.json')
    const usagePath = join(dir, 'usage.json')
    const [hasResult, alreadyExists] = await Promise.all([
      fileExists(resultPath),
      fileExists(usagePath),
    ])
    if (!hasResult || alreadyExists) continue

    let resultText = ''
    try { resultText = await readFile(resultPath, 'utf8') } catch { continue }

    const meta = await readJsonFile(join(dir, 'meta.json'), {})
    const sidecar = buildBackfillSidecar({ kind, unitId, resultText, meta })
    try {
      await writeSidecar({ dir, usagePath, sidecar })
    } catch {
      // Best-effort: read-only mount, ENOSPC, etc. Leave the sidecar missing (coverage gap) and move on.
      continue
    }
  }

  return expectedKeys
}



export async function aggregateRunUsage({ runDir }) {
  // Backfill missing per-unit sidecars before aggregating (idempotent — never overwrites existing).
  // Reuse the expected keys it computed so we don't re-read task.json/objects_to_create.json.
  const expectedKeys = await backfillMissingUsageSidecars({ runDir })
  await backfillOrchestratorUsageSidecars({ runDir })

  const totals = emptyTotals()
  const capturedKeys = []
  const missingKeys = []

  const sidecarSources = new Set()
  const sidecars = await collectJsonSidecars(runDir)
  for (const { key, usage } of sidecars) {
    const t = totalsFromUsageJson(usage)
    totals.total_tokens += t.total_tokens
    totals.input_tokens += t.input_tokens
    totals.output_tokens += t.output_tokens
    totals.tool_uses += t.tool_uses
    totals.duration_ms += t.duration_ms
    totals.usd_estimate += t.usd_estimate
    sidecarSources.add(t.tokens_source)
    capturedKeys.push(key)
  }

  totals.tokens_source = runLevelTokensSource(sidecarSources)
  const seen = new Set(capturedKeys)
  for (const key of expectedKeys) {
    if (!seen.has(key)) missingKeys.push(key)
  }

  const orchestrator = await captureOrchestratorUsage(runDir)
  capturedKeys.push(...orchestrator.capturedKeys)
  missingKeys.push(...orchestrator.missingKeys)
  totals.total_tokens += orchestrator.total_tokens
  totals.tool_uses += orchestrator.tool_uses
  totals.duration_ms += orchestrator.duration_ms
  for (const source of orchestrator.sources) sidecarSources.add(source)

  // Recomputed AFTER the orchestrator captures contribute their provenance. Folding only the
  // per-unit container sidecars in left a run whose only numbers came from backfilled
  // orchestrator estimates while the total still called itself 'not_reported' (#474).
  totals.tokens_source = runLevelTokensSource(sidecarSources)
  // Orchestrator tokens land in total_tokens but not input/output/usd, so a pure estimator
  // label no longer describes the whole picture.
  if (orchestrator.addedTokens && totals.tokens_source === 'estimated') {
    totals.tokens_source = 'mixed'
  }

  let coverage_status
  if (capturedKeys.length === 0) coverage_status = SCOPE_NOT_REPORTED
  else if (missingKeys.length === 0) coverage_status = 'complete'
  else coverage_status = 'partial'

  const breakdown_status = totals.tokens_source === 'estimated'
    ? 'estimated_total_and_io'
    : capturedKeys.length === 0 ? SCOPE_NOT_REPORTED : 'total_only'

  return {
    canonical: {
      requested: true,
      captured_keys: capturedKeys.sort(),
      missing_keys: missingKeys.sort(),
      coverage_status,
      breakdown_status,
      totals,
      source: SCOPE_SUBAGENT_AGGREGATE,
    },
  }
}
