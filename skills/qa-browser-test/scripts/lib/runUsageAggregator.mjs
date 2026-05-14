import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { parseAgentUsageBlock } from '../../../../lib/cost-tracker/usageParser.mjs'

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

async function readMarkdownUsage(req) {
  if (PER_UNIT_AGENTS.has(req.agentName)) return null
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
  const manifest = await readJsonFile(join(runDir, 'objects_to_create.json'), null)
  if (!manifest) return []
  const objectKeys = (manifest.strategy_objects || []).map(o => `object:${o.name}`)
  const standaloneKeys = (manifest.standalone_files || []).map(f => `standalone:${f.name}`)
  return [...objectKeys, ...standaloneKeys]
}

async function expectedScenarioKeys(runDir) {
  const task = await readJsonFile(join(runDir, 'task.json'), null)
  return (task?.scenarios || []).map(s => `scenario:${s.id}`)
}

export async function aggregateRunUsage({ runDir }) {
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

  function runLevelTokensSource(sources) {
    if (sources.size === 0) return 'not_reported'
    if (sources.size === 1 && sources.has('estimated_chars_div_4')) return 'estimated'
    if ([...sources].every(s => s === 'estimator_skipped' || s === 'not_reported')) return 'not_reported'
    return 'mixed'
  }
  totals.tokens_source = runLevelTokensSource(sidecarSources)
  const seen = new Set(capturedKeys)
  for (const key of [...await expectedUnitKeys(runDir), ...await expectedScenarioKeys(runDir)]) {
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

  // If markdown captures added tokens but are not reflected in input/output/usd,
  // the run-level source is no longer purely 'estimated' — mark it 'mixed'.
  if (markdownTokensAdded && totals.tokens_source === 'estimated') {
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
