export function emptyUsageTotals(tokens_source = 'not_reported') {
  return {
    total_tokens: 0,
    input_tokens: 0,
    output_tokens: 0,
    tool_uses: 0,
    duration_ms: 0,
    usd_estimate: 0,
    tokens_source,
  }
}

function numeric(value) {
  return Number(value ?? 0)
}

export function totalsFromUsageJson(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    return emptyUsageTotals('not_reported')
  }
  const input = numeric(json.input_tokens)
  const output = numeric(json.output_tokens)
  const cacheRead = numeric(json.cache_read_tokens)
  const cacheCreate = numeric(json.cache_creation_tokens)
  const componentSum = input + output + cacheRead + cacheCreate
  const explicitTotal = Number(json.total_tokens)
  const total_tokens = componentSum > 0
    ? componentSum
    : Number.isFinite(explicitTotal) ? explicitTotal : 0
  return {
    total_tokens,
    input_tokens: input,
    output_tokens: output,
    tool_uses: numeric(json.tool_uses),
    duration_ms: numeric(json.duration_ms),
    usd_estimate: numeric(json.usd_estimate),
    tokens_source: typeof json.tokens_source === 'string' ? json.tokens_source : 'not_reported',
  }
}

export function usageFromParseUsageBlock(parsed) {
  return totalsFromUsageJson({
    input_tokens: parsed.input,
    output_tokens: parsed.output,
    cache_read_tokens: parsed.cache_read,
    cache_creation_tokens: parsed.cache_creation,
    total_tokens: parsed.total_tokens,
    tokens_source: 'agent_reported',
  })
}

export function usageFromAgentBlock(parsed) {
  return {
    total_tokens: numeric(parsed.total_tokens),
    input_tokens: 0,
    output_tokens: 0,
    tool_uses: numeric(parsed.tool_uses),
    duration_ms: numeric(parsed.duration_ms),
    usd_estimate: 0,
    tokens_source: 'agent_reported',
  }
}

export function normalizeParsedUsage(parsed) {
  if (!parsed || typeof parsed !== 'object') return null
  if ('input' in parsed || 'output' in parsed) return usageFromParseUsageBlock(parsed)
  if (parsed.input_tokens != null || parsed.output_tokens != null || parsed.usd_estimate != null) {
    return totalsFromUsageJson(parsed)
  }
  if (parsed.total_tokens != null) return usageFromAgentBlock(parsed)
  return totalsFromUsageJson(parsed)
}

export function addUsageToTotals(totals, usage) {
  return {
    ...totals,
    total_tokens: totals.total_tokens + numeric(usage.total_tokens),
    input_tokens: totals.input_tokens + numeric(usage.input_tokens),
    output_tokens: totals.output_tokens + numeric(usage.output_tokens),
    tool_uses: totals.tool_uses + numeric(usage.tool_uses),
    duration_ms: totals.duration_ms + numeric(usage.duration_ms),
    usd_estimate: totals.usd_estimate + numeric(usage.usd_estimate),
  }
}

export function emptyOrchestratorCapture() {
  return {
    capturedKeys: [],
    missingKeys: [],
    sources: new Set(),
    total_tokens: 0,
    input_tokens: 0,
    output_tokens: 0,
    tool_uses: 0,
    duration_ms: 0,
    usd_estimate: 0,
    addedTokens: false,
  }
}
