// Pure functions for approximate token/USD estimation.
// Token estimate: Anthropic's published rule-of-thumb ≈ 4 chars / token (English).
// USD rate: published per-million-token rates per model family.

import { join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { resolveUsageTiming } from './usageTiming.mjs'
import { unavailableCacheAndTools } from './usageEstimateFields.mjs'
import {
  AGENT_FOR_KIND,
  locatePrompt,
  isReusedUnit,
  readTextOrNull,
  parseJsonOrSymbol,
} from './usagePromptLookup.mjs'
import { canonicalResultPath, resolveUnitModel } from './usageModelProvenance.mjs'

export { deriveDurationMs, resolveUsageTiming } from './usageTiming.mjs'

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

function unitMetaPath(runDir, kind, unitId) {
  if (kind === 'scenario') return join(runDir, 'scenarios', unitId, 'meta.json')
  if (kind === 'object') return join(runDir, 'objects', unitId, 'meta.json')
  return null
}

function unitIdField(kind) {
  return kind === 'scenario' ? 'scenario_id' : 'object_name'
}

function degraded({ kind, unitId, model, model_source, skipReason }) {
  return {
    agent: AGENT_FOR_KIND[kind] ?? 'unknown',
    [unitIdField(kind)]: unitId,
    input_tokens: 0,
    output_tokens: 0,
    ...unavailableCacheAndTools(),
    duration_ms: 0,
    model,
    model_source,
    usd_estimate: 0,
    tokens_source: 'estimator_skipped',
    rate_source: 'fallback_opus',
    skip_reason: skipReason,
  }
}

export async function estimateUnitUsage({ runDir, kind, unitId, model }) {
  const located = locatePrompt(runDir, kind, unitId)
  const resultPath = located.ok
    ? dispatchOf(located.request).args.output_file
    : canonicalResultPath(runDir, kind, unitId)
  const resolved = resolveUnitModel({ resultPath, runDir, kind, unitId, callerModel: model })
  if (!located.ok) {
    const reused = located.reason === 'prompt_not_found' && await isReusedUnit(runDir, kind, unitId)
    const reason = reused ? 'not_applicable' : located.reason
    return degraded({ kind, unitId, ...resolved, skipReason: reason })
  }

  const envelope = dispatchOf(located.request)
  const promptText = envelope.args.task
  const resultText = readTextOrNull(resultPath)
  if (resultText == null) {
    return degraded({ kind, unitId, ...resolved, skipReason: 'response_not_found' })
  }

  const resultParsed = parseJsonOrSymbol(resultText)
  const result = resultParsed.ok ? resultParsed.value : {}
  const metaPath = unitMetaPath(runDir, kind, unitId)
  const metaParsed = parseJsonOrSymbol(metaPath ? readTextOrNull(metaPath) : null)
  const meta = metaParsed.ok ? metaParsed.value : {}
  const inputTokens = estimateTokensFromText(promptText)
  const outputTokens = estimateTokensFromText(resultText)
  const { usd, rate_source } = estimateUsdCost({ inputTokens, outputTokens, model: resolved.model })

  return {
    agent: envelope.agentName ?? AGENT_FOR_KIND[kind] ?? 'unknown',
    [unitIdField(kind)]: unitId,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    ...unavailableCacheAndTools(),
    ...resolveUsageTiming(result, meta),
    model: resolved.model,
    model_source: resolved.model_source,
    usd_estimate: usd,
    tokens_source: 'estimated_chars_div_4',
    rate_source,
  }
}
