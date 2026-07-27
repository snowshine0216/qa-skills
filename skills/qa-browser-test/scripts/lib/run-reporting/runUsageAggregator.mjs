import { readFile, readdir, writeFile, mkdir, access } from 'node:fs/promises'
import { join, dirname, extname } from 'node:path'
import { parseAgentUsageBlock } from '../../../../../lib/cost-tracker/usageParser.mjs'
import { estimateTokensFromText, estimateUsdCost } from './usageEstimator.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'

const SPAWN_MANIFEST_GLOB = /^spawn_manifest_.*\.json$/
const SCOPE_SUBAGENT_AGGREGATE = 'subagent_aggregate'
const SCOPE_NOT_REPORTED = 'not_reported'
const PER_UNIT_AGENTS = new Set(['qa-object-creator', 'qa-scenario-executor', 'qa-standalone-file-creator'])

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

async function readJsonFile(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return fallback }
}

async function listSpawnManifestPaths(runDir) {
  const entries = await readdir(runDir).catch(() => [])
  return entries.filter(f => SPAWN_MANIFEST_GLOB.test(f)).map(f => join(runDir, f))
}

async function collectMarkdownRequests(runDir) {
  const manifests = await listSpawnManifestPaths(runDir)
  const requests = []
  for (const path of manifests) {
    const manifest = await readJsonFile(path, null)
    for (const r of manifest?.requests || []) {
      const args = r?.openclaw?.args
      if (!args?.output_file || !args?.label) continue
      requests.push({ label: args.label, outputFile: args.output_file, agentName: r.openclaw?.agentName ?? null })
    }
  }
  return requests
}

// A JSON output_file can never carry a markdown `## Usage`/`<usage>` block — some
// agent contracts (dep-classifier: "Write ONLY valid JSON to the output file. No
// markdown wrapping, no commentary") forbid it outright, and even where they
// don't, parseAgentUsageBlock would spuriously match if the JSON payload's own
// content happened to contain that literal text. Read the sibling
// `<label>.usage.json` sidecar instead — the JSON-output equivalent of the
// markdown block, written next to the same output file.
async function readJsonSidecarUsage(req) {
  const sidecarPath = join(dirname(req.outputFile), `${req.label}.usage.json`)
  const json = await readJsonFile(sidecarPath, null)
  if (!json) return null
  const totals = totalsFromUsageJson(json)
  return { total_tokens: totals.total_tokens, tool_uses: totals.tool_uses, duration_ms: totals.duration_ms }
}

async function readMarkdownUsage(req) {
  if (PER_UNIT_AGENTS.has(req.agentName)) return null
  if (extname(req.outputFile) === '.json') return readJsonSidecarUsage(req)
  let raw
  try { raw = await readFile(req.outputFile, 'utf8') } catch { return null }
  return parseAgentUsageBlock(raw)
}

function totalsFromUsageJson(json) {
  const input = Number(json.input_tokens ?? 0)
  const output = Number(json.output_tokens ?? 0)
  const cacheRead = Number(json.cache_read_tokens ?? 0)
  const cacheCreate = Number(json.cache_creation_tokens ?? 0)
  return {
    total_tokens: input + output + cacheRead + cacheCreate,
    input_tokens: input,
    output_tokens: output,
    tool_uses: Number(json.tool_uses ?? 0),
    duration_ms: Number(json.duration_ms ?? 0),
    usd_estimate: Number(json.usd_estimate ?? 0),
    tokens_source: typeof json.tokens_source === 'string' ? json.tokens_source : 'not_reported',
  }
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
  const objectKeys = (manifest.strategy_objects || []).map(o => `object:${o.name}`)
  const standaloneKeys = (manifest.standalone_files || []).map(f => `standalone:${f.name}`)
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

function buildBackfillSidecar({ kind, unitId, resultText }) {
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
    duration_ms: 0,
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

    const sidecar = buildBackfillSidecar({ kind, unitId, resultText })
    try {
      await writeSidecar({ dir, usagePath, sidecar })
    } catch {
      // Best-effort: read-only mount, ENOSPC, etc. Leave the sidecar missing (coverage gap) and move on.
      continue
    }
  }

  return expectedKeys
}

async function defaultWriteSidecar({ dir, usagePath, sidecar }) {
  await mkdir(dir, { recursive: true })
  await writeFile(usagePath, JSON.stringify(sidecar, null, 2), 'utf8')
}

// Phase 4b (B3 / item 9): dep-classifier's output_file is JSON — structurally unable
// to carry a markdown ## Usage block, and its own contract forbids "markdown
// wrapping, no commentary" outright. Mirrors backfillMissingUsageSidecars' estimation
// approach (never a genuine agent-reported count) rather than depending on the
// subagent reliably writing a second sidecar file as a separate tool-call side effect.
// Idempotent — never overwrites an existing sidecar. Best-effort on write failure,
// same as the per-unit backfill: leave the sidecar missing (a coverage gap) rather
// than throw and abort aggregation.
async function backfillDepClassifierUsageSidecar({ runDir, writeSidecar = defaultWriteSidecar }) {
  const requests = await collectMarkdownRequests(runDir)
  const req = requests.find((r) => r.agentName === 'qa-dep-classifier')
  if (!req) return

  const sidecarPath = join(dirname(req.outputFile), `${req.label}.usage.json`)
  if (await fileExists(sidecarPath)) return

  let resultText
  try { resultText = await readFile(req.outputFile, 'utf8') } catch { return }

  const inputTokens = estimateTokensFromText(resultText)
  const { usd } = estimateUsdCost({ inputTokens, outputTokens: 0, model: 'claude-opus-4' })
  const sidecar = {
    input_tokens: inputTokens, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
    tool_uses: 0, duration_ms: 0, usd_estimate: usd, tokens_source: 'estimated_backfill', rate_source: 'fallback_opus',
  }
  try {
    await writeSidecar({ dir: dirname(sidecarPath), usagePath: sidecarPath, sidecar })
  } catch {
    // Best-effort — see doc comment above.
  }
}

export async function aggregateRunUsage({ runDir }) {
  // Backfill missing per-unit sidecars before aggregating (idempotent — never overwrites existing).
  // Reuse the expected keys it computed so we don't re-read task.json/objects_to_create.json.
  const expectedKeys = await backfillMissingUsageSidecars({ runDir })
  await backfillDepClassifierUsageSidecar({ runDir })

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

  const requests = await collectMarkdownRequests(runDir)
  let markdownTokensAdded = false
  for (const req of requests) {
    const tokens = await readMarkdownUsage(req)
    if (!tokens) {
      if (!PER_UNIT_AGENTS.has(req.agentName)) missingKeys.push(req.label)
      continue
    }
    capturedKeys.push(req.label)
    totals.total_tokens += Number(tokens.total_tokens ?? 0)
    totals.tool_uses += Number(tokens.tool_uses ?? 0)
    totals.duration_ms += Number(tokens.duration_ms ?? 0)
    markdownTokensAdded = true
  }

  // If markdown captures added tokens but are not reflected in input/output/usd, the run-level
  // source is no longer a single pure estimator label ('estimated' or 'estimated_backfill') — mark it 'mixed'.
  if (markdownTokensAdded && (totals.tokens_source === 'estimated' || totals.tokens_source === 'estimated_backfill')) {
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
