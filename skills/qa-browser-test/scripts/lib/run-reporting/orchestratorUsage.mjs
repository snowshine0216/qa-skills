// skills/qa-browser-test/scripts/lib/run-reporting/orchestratorUsage.mjs
// Usage accounting for ORCHESTRATOR-LEVEL spawn requests — the calls declared in
// spawn_manifest_*.json, as opposed to the per-unit scenario/object/standalone containers
// that runUsageAggregator.mjs backfills from their own result.json.
//
// Split out of runUsageAggregator.mjs when #474 pushed it past its ratchet baseline. The
// seam is the one the two halves already had: this module knows how a SPAWN REQUEST reports
// its cost (a markdown `<usage>` block, a sibling `<label>.usage.json`, or an estimate from
// the output text); the aggregator knows how to add everything up. The dependency runs one
// way — the aggregator imports this, never the reverse.
//
// #474 in one line: BCIN-8194's run_usage.json listed `dep-classifier` and `final-report` in
// missing_keys, so the reported $2.97 / 97,895 tokens was a FLOOR for the two most expensive
// LLM calls in the pipeline, and could not be used to compare runs or catch a cost regression.

import { readFile, readdir, access } from 'node:fs/promises'
import { join, dirname, extname } from 'node:path'
import { parseAgentUsageBlock } from '../../../../../lib/cost-tracker/usageParser.mjs'
import { sidecarPathFor, writeEstimatedSidecar, defaultWriteSidecar } from './depClassifierUsageBackfill.mjs'

export const SPAWN_MANIFEST_GLOB = /^spawn_manifest_.*\.json$/
export const PER_UNIT_AGENTS = new Set(['qa-object-creator', 'qa-scenario-executor', 'qa-standalone-file-creator'])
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

/**
 * I/O: every orchestrator-level request's contribution to the run total.
 *
 * `sources` carries each capture's provenance so the caller can label the run honestly: a
 * sidecar declares its own `tokens_source` (including `estimated_backfill` for a #474
 * backfill), while a genuine agent-emitted `<usage>` block is a real reported count. Before
 * this, orchestrator captures added tokens without contributing any provenance at all, so a
 * run whose only numbers were backfilled estimates still called its total 'not_reported'.
 *
 * A PER_UNIT agent is never counted missing here — its cost lives in its own container
 * sidecar, which runUsageAggregator collects separately.
 */
export async function captureOrchestratorUsage(runDir) {
  const requests = await collectMarkdownRequests(runDir)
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

// Idempotent — never overwrites an existing sidecar. Discovery lives here (this
// module owns the request list); producing the sidecar itself lives in
// depClassifierUsageBackfill.mjs, which also owns its two recorded failure paths.
//
// #474 widened this from the single hardcoded `qa-dep-classifier` to EVERY orchestrator-level
// call whose usage cannot otherwise be recovered. The narrow version was written for the one
// agent whose output is JSON and therefore structurally unable to carry a markdown `## Usage`
// block — but a markdown output only reports usage if the agent actually emits the block, and
// when the qa-run-summarizer did not, nothing caught it. BCIN-8194's run_usage.json named
// both: missing_keys ["dep-classifier", "final-report", ...], which made the reported total a
// floor, not a total, for the two most expensive LLM calls in the pipeline.
//
// PER_UNIT_AGENTS are excluded — scenario/object/standalone units have their own container
// sidecar contract, backfilled by backfillMissingUsageSidecars above.
export async function backfillOrchestratorUsageSidecars({ runDir, writeSidecar = defaultWriteSidecar }) {
  const requests = await collectMarkdownRequests(runDir)
  for (const req of requests) {
    if (PER_UNIT_AGENTS.has(req.agentName)) continue
    if (await fileExists(sidecarPathFor(req))) continue
    // A genuine self-reported block always wins: an estimate must never displace a real count.
    if (await readMarkdownUsage(req)) continue

    await writeEstimatedSidecar({ runDir, req, writeSidecar })
  }
}
