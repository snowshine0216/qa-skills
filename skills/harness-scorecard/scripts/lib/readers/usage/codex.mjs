// Codex rollout log → one usage reading, in the Claude reading's shape (SPEC-stage-2-receipts §4.2).
// Pure. Only `session_meta`, `turn_context` and `token_count` records are parsed; every other line
// is dropped unread. The reading holds numbers, model ids, the session id and fixed strings.
//
// Codex reports no cost, so usable tokens give `tokens-only` / `COST_NOT_REPORTED`. Token
// categories are disjoint so input + output + cacheRead + cacheCreation is the total:
// input = input_tokens − cached_input_tokens, cacheRead = cached_input_tokens,
// cacheCreation = cache_write_input_tokens, output = output_tokens (reasoning is inside output).
// If total_tokens disagrees with that sum the tokens are still mapped and `warnings` carries
// TOKENS_TOTAL_MISMATCH (the check is skipped while any part is null). A payload.model that is not
// a plain model id is dropped as if absent and adds MODEL_ID_INVALID.
import { MODEL_ID_INVALID, isModelId } from './values.mjs'

const MARKERS = Object.freeze(['"type":"session_meta"', '"type":"turn_context"', '"type":"token_count"'])

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const numOrNull = (v) => (isNum(v) ? v : null)
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

const kindOf = (record) => {
  if (record?.type === 'session_meta' || record?.type === 'turn_context') return record.type
  return record?.type === 'event_msg' && record.payload?.type === 'token_count' ? 'token_count' : null
}

const parseLine = (line) => {
  try {
    const record = JSON.parse(line)
    const kind = kindOf(record)
    return kind ? { kind, payload: record.payload } : { ignored: true }
  } catch {
    return { bad: true }
  }
}

const hasModel = (p) => p.payload?.model !== undefined && p.payload?.model !== null && p.payload?.model !== ''
const modelOf = (p) => (isModelId(p.payload?.model) ? p.payload.model : null)
const isNamingRecord = (p) => p.kind === 'turn_context' || p.kind === 'session_meta'

// Usage records (token_count with info.total_token_usage), models in file order, bad-line count.
const scan = (lines) => {
  const parsed = (lines ?? []).filter((l) => typeof l === 'string' && MARKERS.some((m) => l.includes(m))).map(parseLine)
  return {
    totals: parsed.filter((p) => p.kind === 'token_count' && isObject(p.payload?.info?.total_token_usage)).map((p) => p.payload.info.total_token_usage),
    turnModels: parsed.filter((p) => p.kind === 'turn_context').map(modelOf).filter(Boolean),
    metaModels: parsed.filter((p) => p.kind === 'session_meta').map(modelOf).filter(Boolean),
    invalidModel: parsed.some((p) => isNamingRecord(p) && hasModel(p) && modelOf(p) === null),
    skipped: parsed.filter((p) => p.bad).length,
  }
}

const isMonotonic = (totals) => {
  const values = totals.map((t) => t.total_tokens).filter(isNum)
  return values.every((v, i) => i === 0 || v >= values[i - 1])
}

const nonCachedInput = (input, cached) => (input !== null && cached !== null && input >= cached ? input - cached : null)

const tokensOf = (usage) => {
  const cacheRead = numOrNull(usage.cached_input_tokens)
  return {
    input: nonCachedInput(numOrNull(usage.input_tokens), cacheRead),
    output: numOrNull(usage.output_tokens),
    cacheRead,
    cacheCreation: numOrNull(usage.cache_write_input_tokens),
  }
}

const tokenWarnings = (tokens, total) => {
  const parts = Object.values(tokens)
  if (!isNum(total) || !parts.every(isNum)) return []
  return parts.reduce((a, b) => a + b, 0) === total ? [] : ['TOKENS_TOTAL_MISMATCH']
}

const warningsOf = (tokens, total, invalidModel) => [...tokenWarnings(tokens, total), ...(invalidModel ? [MODEL_ID_INVALID] : [])]

const modelsOf = ({ turnModels, metaModels }) => {
  const ids = [...new Set([...turnModels, ...metaModels])].sort()
  return {
    models: ids.map((id) => ({ id, costUsd: null, outputTokens: null })),
    primaryModel: turnModels.at(-1) ?? metaModels.at(-1) ?? null,
  }
}

const notCovered = (costSkipReason) => ({
  status: 'not-covered', costUsd: null, costSource: null, costSkipReason, tokens: null, models: [], primaryModel: null, warnings: [],
})

const verdictOf = (scanned) => {
  const { totals } = scanned
  if (totals.length === 0) return notCovered('NO_USAGE')
  if (!isMonotonic(totals)) return notCovered('TOKENS_NOT_MONOTONIC')
  const last = totals.at(-1)
  const tokens = tokensOf(last)
  if (Object.values(tokens).every((v) => v === null)) return notCovered('NO_USAGE')
  return {
    status: 'tokens-only', costUsd: null, costSource: null, costSkipReason: 'COST_NOT_REPORTED',
    tokens, ...modelsOf(scanned), warnings: warningsOf(tokens, last.total_tokens, scanned.invalidModel),
  }
}

// Codex reports no durations (SPEC-by-function §4).
const timeOf = (verdict) => ({ activeMs: null, timeSkipReason: verdict.status === 'not-covered' ? verdict.costSkipReason : 'TIME_NOT_REPORTED' })

export const readCodexUsage = ({ sessionId, lines, readAt }) => {
  const scanned = scan(lines)
  const verdict = verdictOf(scanned)
  return { runtime: 'codex', sessionId, ...verdict, ...timeOf(verdict), records: scanned.totals.length, skipped: scanned.skipped, readAt }
}
