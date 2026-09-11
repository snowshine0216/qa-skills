// The PURE half of usageParser.mjs — text in, token counts out. No I/O.
//
// Extracted so a pure consumer can reuse the exact parsing rules without
// inheriting a `node:fs` import. lib/run-trace/llm.mjs is the first: the trace
// and the cost report must draw the "a reported zero is not a measurement" line
// identically, or one channel says a call cost 0 tokens while the other says
// 1369. usageParser.mjs re-exports every name below, so existing importers are
// unchanged.

const KEY_MAP = {
  input_tokens: 'input',
  output_tokens: 'output',
  cache_read_tokens: 'cache_read',
  cache_creation_tokens: 'cache_creation',
  total_tokens: 'total_tokens',
}

function emptyTokens() {
  return { input: 0, output: 0, cache_read: 0, cache_creation: 0 }
}

function normalizeTokenNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null
  }

  return value
}

function withoutAgentUsageBlocks(section) {
  return section.replace(/<usage>.*?<\/usage>/gs, '')
}

function parseTotalOnlyUsage(section) {
  const match = withoutAgentUsageBlocks(section).match(/^\s*total_tokens:\s*(-?\d+)\s*$/m)
  if (!match) return null
  const value = normalizeTokenNumber(Number(match[1]))
  return value == null ? null : { total_tokens: value }
}

export function parseUsageBlock(markdown) {
  const usageIdx = markdown.search(/^## Usage\s*$/m)
  if (usageIdx === -1) return null
  const afterHeading = markdown.indexOf('\n', usageIdx) + 1
  const rest = markdown.slice(afterHeading)
  const nextHeadingMatch = rest.match(/^## /m)
  const section = nextHeadingMatch ? rest.slice(0, nextHeadingMatch.index) : rest
  const out = emptyTokens()
  let hasParsedField = false
  for (const line of section.split('\n')) {
    const lineMatch = line.match(/^- (\w+):\s*(-?\d+)\s*$/)
    if (!lineMatch) continue
    const mapped = KEY_MAP[lineMatch[1]]
    const value = normalizeTokenNumber(Number(lineMatch[2]))
    if (mapped && value != null) {
      out[mapped] = value
      hasParsedField = true
    }
  }
  return hasParsedField ? out : parseTotalOnlyUsage(section)
}

function copySidecarTiming(obj, tokens) {
  const duration_ms = normalizeTokenNumber(obj.duration_ms)
  const timing_source = typeof obj.timing_source === 'string' && obj.timing_source.trim() !== ''
    ? obj.timing_source
    : undefined
  return {
    ...tokens,
    ...(duration_ms != null ? { duration_ms } : {}),
    ...(timing_source ? { timing_source } : {}),
  }
}

export function parseUsageSidecar(raw) {
  let obj
  try { obj = JSON.parse(raw) } catch { return null }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null
  const out = emptyTokens()
  let hasParsedField = false
  for (const [k, mapped] of Object.entries(KEY_MAP)) {
    const value = normalizeTokenNumber(obj[k])
    if (value != null) {
      out[mapped] = value
      hasParsedField = true
    }
  }
  return hasParsedField ? copySidecarTiming(obj, out) : null
}

export function sidecarProvenance(raw) {
  try {
    const obj = JSON.parse(raw)
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null
    if (typeof obj.tokens_source === 'string' && obj.tokens_source.trim() !== '') {
      return obj.tokens_source
    }
    return obj.source === 'exact' || obj.source === 'estimated' ? obj.source : null
  } catch {
    return null
  }
}

export function usageTokensAndTiming(parsed) {
  const { duration_ms, timing_source, ...tokens } = parsed
  return {
    tokens,
    ...(typeof duration_ms === 'number' ? { duration_ms } : {}),
    ...(typeof timing_source === 'string' && timing_source ? { timing_source } : {}),
  }
}

export function collectedUsageReport({ stage, attempt, tokens, source, duration_ms, timing_source }) {
  return {
    stage,
    attempt,
    tokens,
    source,
    ...(typeof duration_ms === 'number' ? { duration_ms } : {}),
    ...(typeof timing_source === 'string' && timing_source ? { timing_source } : {}),
  }
}

export function parseUsageCandidate(relPath, raw, { allowAgentUsageBlocks = true, estimator, priorZeroOnly = false }) {
  let sawZeroOnlyUsage = priorZeroOnly

  if (relPath.endsWith('.json')) {
    const parsed = parseUsageSidecar(raw)
    if (parsed) {
      const split = usageTokensAndTiming(parsed)
      if (!tokensAllZero(split.tokens)) {
        return { ...split, source: sidecarProvenance(raw) || 'usage.json', sawZeroOnlyUsage }
      }
      sawZeroOnlyUsage = true
    }
  } else {
    const parsed = parseUsageBlock(raw)
    if (parsed) {
      if (!tokensAllZero(parsed)) return { tokens: parsed, source: 'block', sawZeroOnlyUsage }
      sawZeroOnlyUsage = true
    }

    if (allowAgentUsageBlocks !== false) {
      const agentParsed = parseAgentUsageBlock(raw)
      if (agentParsed) {
        if (!tokensAllZero(agentParsed)) {
          return { tokens: agentParsed, source: 'agent_usage', sawZeroOnlyUsage }
        }
        sawZeroOnlyUsage = true
      }
    }
  }

  if (typeof estimator === 'function') {
    const source = sawZeroOnlyUsage ? 'estimated_fallback' : 'estimated'
    return { tokens: estimator(raw, { role: 'output' }), source, sawZeroOnlyUsage }
  }

  return { unresolved: true, sawZeroOnlyUsage }
}

export function parseAgentUsageBlock(text) {
  const usageMatch = text.match(/<usage>(.*?)<\/usage>/s)
  if (!usageMatch) return null

  const content = usageMatch[1]
  const tokenMatch = content.match(/total_tokens:\s*(\d+)/)
  if (!tokenMatch) return null

  const toolMatch = content.match(/tool_uses:\s*(\d+)/)
  const durationMatch = content.match(/duration_ms:\s*(\d+)/)

  return {
    total_tokens: Number(tokenMatch[1]),
    tool_uses: toolMatch ? Number(toolMatch[1]) : 0,
    duration_ms: durationMatch ? Number(durationMatch[1]) : 0,
  }
}

/**
 * True when a parsed usage block reports nothing at all. A subagent that failed
 * to capture its usage emits every counter as 0, and treating that as a
 * measurement of zero is how "this call cost nothing" reaches a dashboard.
 */
export function tokensAllZero(tokens) {
  if (!tokens) return true
  const fields = ['input', 'output', 'cache_read', 'cache_creation', 'total_tokens']
  return fields.every((key) => !tokens[key])
}
