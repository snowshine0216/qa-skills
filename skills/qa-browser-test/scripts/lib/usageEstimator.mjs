// Pure functions for approximate token/USD estimation.
// Token estimate: Anthropic's published rule-of-thumb ≈ 4 chars / token (English).
// USD rate: published per-million-token rates per model family.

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
    if (r?.openclaw?.env?.QA_BROWSER_UNIT_ID === unitId) return r
  }
  return null
}

function locatePrompt(runDir, kind, unitId) {
  if (kind === 'scenario') {
    const path = join(runDir, `spawn_manifest_exec_${unitId}.json`)
    const parsed = parseJsonOrSymbol(readTextOrNull(path))
    if (!parsed.ok && parsed.reason === 'missing') return { ok: false, reason: 'prompt_not_found' }
    if (!parsed.ok) return { ok: false, reason: 'manifest_parse_error' }
    const req = parsed.value?.requests?.[0]
    if (!req?.openclaw?.args?.task) return { ok: false, reason: 'prompt_not_found' }
    return { ok: true, request: req, manifestPath: path }
  }
  const prefix = kind === 'object' ? 'spawn_manifest_objects' : 'spawn_manifest_standalone'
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

function deriveDurationMs(result) {
  const start = Date.parse(result?.started_at ?? '')
  const end = Date.parse(result?.completed_at ?? '')
  if (Number.isNaN(start) || Number.isNaN(end)) return 0
  return Math.max(0, end - start)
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

export function estimateUnitUsage({ runDir, kind, unitId, model }) {
  const located = locatePrompt(runDir, kind, unitId)
  if (!located.ok) return degraded({ kind, unitId, model, skipReason: located.reason })

  const promptText = located.request.openclaw.args.task
  const resultPath = located.request.openclaw.args.output_file
  const resultText = readTextOrNull(resultPath)
  if (resultText == null) return degraded({ kind, unitId, model, skipReason: 'response_not_found' })

  const resultParsed = parseJsonOrSymbol(resultText)
  const result = resultParsed.ok ? resultParsed.value : {}

  const inputTokens = estimateTokensFromText(promptText)
  const outputTokens = estimateTokensFromText(resultText)
  const { usd, rate_source } = estimateUsdCost({ inputTokens, outputTokens, model })

  return {
    agent: located.request.openclaw.agentName ?? AGENT_FOR_KIND[kind] ?? 'unknown',
    [unitIdField(kind)]: unitId,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    tool_uses: deriveToolUses(result),
    duration_ms: deriveDurationMs(result),
    model,
    usd_estimate: usd,
    tokens_source: 'estimated_chars_div_4',
    rate_source,
  }
}
