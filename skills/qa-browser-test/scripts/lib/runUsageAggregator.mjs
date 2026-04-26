import { readFile, readdir } from 'node:fs/promises'
import { join, basename, extname } from 'node:path'
import { parseAgentUsageBlock } from '../../../../lib/cost-tracker/usageParser.mjs'

const SPAWN_MANIFEST_GLOB = /^spawn_manifest_.*\.json$/

// total_tokens_scope constants
const SCOPE_SUBAGENT_AGGREGATE = 'subagent_aggregate'
const SCOPE_NOT_REPORTED = 'not_reported'

function emptyTotals() {
  // input/output/cache token breakdown is unavailable from agent usage blocks (total_only)
  return { total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: SCOPE_SUBAGENT_AGGREGATE }
}

async function readJsonFile(path, fallback) {
  try {
    const raw = await readFile(path, 'utf8')
    return JSON.parse(raw)
  } catch { return fallback }
}

async function listSpawnManifestPaths(runDir) {
  const entries = await readdir(runDir).catch(() => [])
  return entries.filter(f => SPAWN_MANIFEST_GLOB.test(f)).map(f => join(runDir, f))
}

async function collectRequests(runDir) {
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

async function readUsageForRequest(req, runDir) {
  if (req.agentName === 'qa-standalone-file-creator') {
    // Key uses req.label (sanitised), matching what qa-standalone-file-creator writes as its
    // sidecar filename. Previous versions keyed by basename(outputFile) which diverged when
    // the producer switched to label-derived names — new runs use label exclusively.
    const base = req.label.replace(/[^A-Za-z0-9._-]/g, '_')
    const sidecar = await readJsonFile(join(runDir, `standalone_result_${base}.json`), null)
    if (!sidecar) return null
    return { total_tokens: Number(sidecar.total_tokens ?? 0), tool_uses: Number(sidecar.tool_uses ?? 0), duration_ms: Number(sidecar.duration_ms ?? 0) }
  }
  let raw
  try { raw = await readFile(req.outputFile, 'utf8') } catch { return null }
  return parseAgentUsageBlock(raw)
}

export async function aggregateRunUsage({ runDir }) {
  const requests = await collectRequests(runDir)
  const totals = emptyTotals()
  const capturedKeys = []
  const missingKeys = []
  for (const req of requests) {
    const tokens = await readUsageForRequest(req, runDir)
    if (!tokens) { missingKeys.push(req.label); continue }
    capturedKeys.push(req.label)
    totals.total_tokens += Number(tokens.total_tokens ?? 0)
    totals.tool_uses += Number(tokens.tool_uses ?? 0)
    totals.duration_ms += Number(tokens.duration_ms ?? 0)
  }
  let coverage_status
  if (capturedKeys.length === 0) coverage_status = SCOPE_NOT_REPORTED
  else if (missingKeys.length === 0) coverage_status = 'complete'
  else coverage_status = 'partial'
  return {
    canonical: {
      requested: true,
      captured_keys: capturedKeys.sort(),
      missing_keys: missingKeys.sort(),
      coverage_status,
      breakdown_status: capturedKeys.length === 0 ? SCOPE_NOT_REPORTED : 'total_only',
      totals,
      source: SCOPE_SUBAGENT_AGGREGATE,
    },
  }
}
