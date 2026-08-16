// skills/qa-browser-test/scripts/lib/run-reporting/orchestratorUsage.mjs
// Orchestrator-level spawn usage discovery, capture, and missing-sidecar backfill.
// Per-unit agents are excluded because their containers own usage accounting.

import { readFile, readdir, access, realpath } from 'node:fs/promises'
import { dirname, join, extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { parseAgentUsageBlock } from '../../../../../lib/cost-tracker/usageParser.mjs'
import { sidecarPathFor, writeEstimatedSidecar, defaultWriteSidecar } from './depClassifierUsageBackfill.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'

export const SPAWN_MANIFEST_GLOB = /^spawn_manifest_.*\.json$/
export const PER_UNIT_AGENTS = new Set(['qa-object-creator', 'qa-scenario-executor', 'qa-standalone-file-creator'])
const safeLabel = (value) => typeof value === 'string' && value.length > 0 && value.length <= 255
  && value !== '.' && value !== '..' && !value.includes('/') && !value.includes('\\') && !value.includes('\0')
const pathInside = (root, candidate) => {
  const rel = relative(resolve(root), resolve(candidate))
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}
const outputPath = (runDir, value) => isAbsolute(value) ? resolve(value) : resolve(runDir, value)
export async function readJsonFile(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return fallback }
}
async function listSpawnManifestPaths(runDir) {
  const entries = await readdir(runDir).catch(() => [])
  return entries.filter(f => SPAWN_MANIFEST_GLOB.test(f)).map(f => join(runDir, f))
}
export async function collectMarkdownRequests(runDir) {
  const manifests = await listSpawnManifestPaths(runDir)
  const requests = []
  for (const path of manifests) {
    const manifest = await readJsonFile(path, null)
    for (const r of manifest?.requests || []) {
      const envelope = dispatchOf(r)
      const args = envelope.args
      if (!args?.output_file || !safeLabel(args?.label)) continue
      const resolvedOutput = outputPath(runDir, args.output_file)
      if (!pathInside(runDir, resolvedOutput)) continue
      requests.push({
        label: args.label,
        outputFile: resolvedOutput,
        agentName: envelope.agentName ?? null,
        manifestPath: path,
      })
    }
  }
  return requests
}

const DEP_CLASSIFIER_ARCHIVE = 'context/dependency_classifier_output.json'

const completedOutputFor = (request, traceRecords, runDir) => [...traceRecords].reverse().find((record) => (
  record?.kind === 'llm'
  && record.lifecycle === 'completed'
  && typeof record.output_path === 'string'
  && pathInside(runDir, outputPath(runDir, record.output_path))
  && (record.manifest_path === request.manifestPath
    || String(record.call_id ?? '').includes(`::${request.label}::`))
))?.output_path ?? null

/** Pure: resolve the promoted output without mutating the manifest request. */
export function resolveEffectiveOutputRequest({ request, runDir, traceRecords = [] }) {
  const tracedRaw = completedOutputFor(request, Array.isArray(traceRecords) ? traceRecords : [], runDir)
  const traced = tracedRaw ? outputPath(runDir, tracedRaw) : null
  const compatibilityArchive = request.agentName === 'qa-dep-classifier'
    ? join(runDir, DEP_CLASSIFIER_ARCHIVE)
    : null
  return { ...request, outputFile: traced ?? compatibilityArchive ?? request.outputFile,
    outputResolution: traced ? 'completed_trace' : compatibilityArchive ? 'dep_classifier_archive' : 'manifest' }
}

async function collectEffectiveRequests(runDir) {
  const [requests, traceRaw] = await Promise.all([
    collectMarkdownRequests(runDir),
    readFile(join(runDir, 'trace.jsonl'), 'utf8').catch(() => ''),
  ])
  const traceRecords = traceRaw.split('\n').flatMap((line) => {
    if (!line.trim()) return []
    try { return [JSON.parse(line)] } catch { return [] }
  })
  const unique = new Map()
  const realRunDir = await realpath(runDir)
  for (const request of requests) {
    const resolved = resolveEffectiveOutputRequest({ request, runDir, traceRecords })
    const effective = resolved.outputResolution === 'dep_classifier_archive'
      && !await fileExists(resolved.outputFile)
      ? { ...resolved, outputFile: request.outputFile, outputResolution: 'manifest' }
      : resolved
    const actual = await realpath(effective.outputFile).catch(() => null)
    if (actual && !pathInside(realRunDir, actual)) continue
    unique.set(`${effective.agentName ?? ''}:${effective.label}:${effective.outputFile}`, {
      ...effective,
      confinementRoot: realRunDir,
      outputRealPath: actual,
    })
  }
  return [...unique.values()]
}
// JSON outputs use a confined sibling usage sidecar; their payload cannot carry markdown usage.
async function readJsonSidecarUsage(req) {
  const sidecarPath = sidecarPathFor(req)
  const [actualOutput, actualSidecar] = await Promise.all([
    realpath(req.outputFile).catch(() => null),
    realpath(sidecarPath).catch(() => null),
  ])
  const confined = actualOutput && actualSidecar && req.confinementRoot
    && pathInside(req.confinementRoot, actualOutput)
    && pathInside(req.confinementRoot, actualSidecar)
    && dirname(actualOutput) === dirname(actualSidecar)
  if (!confined) return null
  const json = await readJsonFile(actualSidecar, null)
  if (!json) return null
  const totals = totalsFromUsageJson(json)
  return {
    total_tokens: totals.total_tokens,
    tool_uses: totals.tool_uses,
    duration_ms: totals.duration_ms,
    // Carried so the RUN-LEVEL label can tell an estimate from an agent-reported count.
    // Without it a backfilled sidecar contributed tokens to the total while the total still
    // called itself 'not_reported' — a number with a provenance that disowned it.
    tokens_source: totals.tokens_source,
  }
}
// A markdown output reports usage two ways, in priority order: its own `## Usage` block (a
// real agent-reported count) or, failing that, the `<label>.usage.json` sidecar beside it.
// Before #474 only the block was consulted for markdown, so an agent that simply did not emit
// one — the qa-run-summarizer, every run — vanished from the total with no fallback.
export async function readMarkdownUsage(req) {
  if (PER_UNIT_AGENTS.has(req.agentName)) return null
  if (extname(req.outputFile) === '.json') return readJsonSidecarUsage(req)
  let raw
  try { raw = await readFile(req.outputFile, 'utf8') } catch { return null }
  return parseAgentUsageBlock(raw) ?? readJsonSidecarUsage(req)
}
export function totalsFromUsageJson(json) {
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
async function fileExists(path) {
  try { await access(path); return true } catch { return false }
}

/** I/O: aggregate every orchestrator-level request with explicit usage provenance. */
export async function captureOrchestratorUsage(runDir) {
  const requests = await collectEffectiveRequests(runDir)
  const out = {
    capturedKeys: [], missingKeys: [], sources: new Set(),
    total_tokens: 0, tool_uses: 0, duration_ms: 0, addedTokens: false,
  }
  for (const req of requests) {
    const tokens = await readMarkdownUsage(req)
    if (!tokens) {
      if (!PER_UNIT_AGENTS.has(req.agentName)) out.missingKeys.push(req.label)
      continue
    }
    out.capturedKeys.push(req.label)
    out.total_tokens += Number(tokens.total_tokens ?? 0)
    out.tool_uses += Number(tokens.tool_uses ?? 0)
    out.duration_ms += Number(tokens.duration_ms ?? 0)
    out.sources.add(tokens.tokens_source ?? 'agent_reported')
    out.addedTokens = true
  }
  return out
}

// Idempotently estimate missing orchestrator sidecars; per-unit containers stay excluded.
export async function backfillOrchestratorUsageSidecars({ runDir, writeSidecar = defaultWriteSidecar }) {
  const requests = await collectEffectiveRequests(runDir)
  for (const req of requests) {
    if (PER_UNIT_AGENTS.has(req.agentName)) continue
    if (await fileExists(sidecarPathFor(req))) continue
    // A genuine self-reported block always wins: an estimate must never displace a real count.
    if (await readMarkdownUsage(req)) continue

    await writeEstimatedSidecar({ runDir, req, writeSidecar })
  }
}
