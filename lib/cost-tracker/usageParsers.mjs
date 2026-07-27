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
  return hasParsedField ? out : null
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
  return hasParsedField ? out : null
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
