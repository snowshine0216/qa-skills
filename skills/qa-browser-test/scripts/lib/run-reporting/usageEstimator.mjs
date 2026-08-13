// Pure functions for approximate token/USD estimation.
// Token estimate: Anthropic's published rule-of-thumb ≈ 4 chars / token (English).
// USD rate: published per-million-token rates per model family.

import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'

export const MODEL_RATES = Object.freeze({
  'claude-opus-4':   { inputUsdPerMTok: 15.0, outputUsdPerMTok: 75.0 },
  'claude-sonnet-4': { inputUsdPerMTok:  3.0, outputUsdPerMTok: 15.0 },
  'claude-haiku-4':  { inputUsdPerMTok:  1.0, outputUsdPerMTok:  5.0 },
})
const FALLBACK_KEY = 'claude-opus-4'

export function estimateTokensFromText(text) {
  if (typeof text !== 'string' || text.length === 0) return 0
  return Math.ceil(text.length / 4)
}

function pickRate(model) {
  if (typeof model === 'string') {
    for (const key of Object.keys(MODEL_RATES)) {
      if (model.startsWith(key)) return { rate: MODEL_RATES[key], source: 'model_table' }
    }
  }
  return { rate: MODEL_RATES[FALLBACK_KEY], source: 'fallback_opus' }
}

export function estimateUsdCost({ inputTokens, outputTokens, model }) {
  const { rate, source } = pickRate(model)
  const usd = (inputTokens * rate.inputUsdPerMTok + outputTokens * rate.outputUsdPerMTok) / 1_000_000
  return { usd, rate_source: source }
}

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { resolveUsageTiming } from './usageTiming.mjs'

export { deriveDurationMs, resolveUsageTiming } from './usageTiming.mjs'

const AGENT_FOR_KIND = Object.freeze({
  scenario: 'qa-scenario-executor',
  object: 'qa-object-creator',
  standalone: 'qa-standalone-file-creator',
})

function readTextOrNull(path) {
  try { return readFileSync(path, 'utf8') } catch { return null }
}

function parseJsonOrSymbol(text) {
  if (text == null) return { ok: false, reason: 'missing' }
  try { return { ok: true, value: JSON.parse(text) } }
  catch { return { ok: false, reason: 'parse_error' } }
}

function listSpawnManifests(runDir, prefix) {
  let entries
  try { entries = readdirSync(runDir) } catch { return [] }
  return entries
    .filter(f => f.startsWith(prefix) && f.endsWith('.json'))
    .map(f => join(runDir, f))
}

function findRequestByUnitId(manifest, unitId) {
  if (!manifest || !Array.isArray(manifest.requests)) return null
  for (const r of manifest.requests) {
    if (dispatchOf(r).env?.QA_BROWSER_UNIT_ID === unitId) return r
  }
  return null
}

const MANIFEST_PREFIX_FOR_KIND = Object.freeze({
  scenario: 'spawn_manifest_exec',
  object: 'spawn_manifest_objects',
  standalone: 'spawn_manifest_standalone',
})

// A reused fixture is never dispatched, so no prompt exists for it and none ever
// will. `objects_to_create.json` carries the only reuse signal (`reused_from_inventory`),
// and it lives in the runDir the estimator already reads. Consulted only after a
// prompt lookup has failed, so a successful estimate is never masked by it.
//
// Scoped to the kinds reuse can apply to: only objects and standalone files are
// declared there. A scenario is never reused, so without this a scenario whose id
// collided with a reused object's name would be written off as expected zero cost
// instead of reporting a real lookup failure.
const REUSABLE_KINDS = new Set(['object', 'standalone'])

async function isReusedUnit(runDir, kind, unitId) {
  if (!REUSABLE_KINDS.has(kind)) return false
  // readObjectsManifest resolves both "no manifest at all" and a malformed manifest
  // uniformly to null here (mirrors the old parseJsonOrSymbol(...).ok===false branch,
  // which never distinguished the two either — both mean "cannot confirm reuse").
  const manifest = await readObjectsManifest(runDir).catch(() => null)
  if (!manifest) return false
  const entries = [
    ...(manifest.strategy_objects ?? []),
    ...(manifest.standalone_files ?? []),
  ]
  return entries.some(e => e?.name === unitId && e?.reused_from_inventory === true)
}

// Every kind resolves the same way: list each manifest sharing the kind's prefix and
// match on QA_BROWSER_UNIT_ID. Scenarios must not assume a per-unit filename — parallel
// dispatch (the default) writes one shared `spawn_manifest_exec_batch.json`, while the
// serial path writes `spawn_manifest_exec_<id>.json`; the prefix covers both.
function locatePrompt(runDir, kind, unitId) {
  const prefix = MANIFEST_PREFIX_FOR_KIND[kind]
  if (!prefix) return { ok: false, reason: 'prompt_not_found' }
  const manifests = listSpawnManifests(runDir, prefix)
  for (const path of manifests) {
    const parsed = parseJsonOrSymbol(readTextOrNull(path))
    if (!parsed.ok && parsed.reason === 'parse_error') return { ok: false, reason: 'manifest_parse_error' }
    if (!parsed.ok) continue
    const req = findRequestByUnitId(parsed.value, unitId)
    if (req) return { ok: true, request: req, manifestPath: path }
  }
  return { ok: false, reason: 'prompt_not_found' }
}

function deriveToolUses(result) {
  if (typeof result?.steps_total === 'number') return result.steps_total
  if (Array.isArray(result?.errors)) return result.errors.length
  return 0
}

function unitMetaPath(runDir, kind, unitId) {
  if (kind === 'scenario') return join(runDir, 'scenarios', unitId, 'meta.json')
  if (kind === 'object') return join(runDir, 'objects', unitId, 'meta.json')
  return null
}
function unitIdField(kind) {
  return kind === 'scenario' ? 'scenario_id' : 'object_name'
}

function degraded({ kind, unitId, model, skipReason }) {
  return {
    agent: AGENT_FOR_KIND[kind] ?? 'unknown',
    [unitIdField(kind)]: unitId,
    input_tokens: 0,
    output_tokens: 0,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    tool_uses: 0,
    duration_ms: 0,
    model,
    usd_estimate: 0,
    tokens_source: 'estimator_skipped',
    rate_source: 'fallback_opus',
    skip_reason: skipReason,
  }
}

export async function estimateUnitUsage({ runDir, kind, unitId, model }) {
  const located = locatePrompt(runDir, kind, unitId)
  if (!located.ok) {
    // A missing prompt means "genuinely zero cost" for a reused fixture but "the lookup
    // broke" for anything else. Reporting both as prompt_not_found hides real failures
    // behind expected ones. A parse error is always a real failure, never reuse.
    const reused = located.reason === 'prompt_not_found' && await isReusedUnit(runDir, kind, unitId)
    const reason = reused ? 'not_applicable' : located.reason
    return degraded({ kind, unitId, model, skipReason: reason })
  }

  const envelope = dispatchOf(located.request)
  const promptText = envelope.args.task
  const resultPath = envelope.args.output_file
  const resultText = readTextOrNull(resultPath)
  if (resultText == null) return degraded({ kind, unitId, model, skipReason: 'response_not_found' })

  const resultParsed = parseJsonOrSymbol(resultText)
  const result = resultParsed.ok ? resultParsed.value : {}
  const metaPath = unitMetaPath(runDir, kind, unitId)
  const metaParsed = parseJsonOrSymbol(metaPath ? readTextOrNull(metaPath) : null)
  const meta = metaParsed.ok ? metaParsed.value : {}
  const timing = resolveUsageTiming(result, meta)

  const inputTokens = estimateTokensFromText(promptText)
  const outputTokens = estimateTokensFromText(resultText)
  const { usd, rate_source } = estimateUsdCost({ inputTokens, outputTokens, model })

  return {
    agent: envelope.agentName ?? AGENT_FOR_KIND[kind] ?? 'unknown',
    [unitIdField(kind)]: unitId,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    tool_uses: deriveToolUses(result),
    ...timing,
    model,
    usd_estimate: usd,
    tokens_source: 'estimated_chars_div_4',
    rate_source,
  }
}
