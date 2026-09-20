function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]))
}

export const canonicalLocator = (locator) => JSON.stringify(stableValue(locator))

function lineRange(locator) {
  if (typeof locator === 'string') {
    const match = /^line:(\d+)(?:-(\d+))?$/.exec(locator.trim())
    return match ? { start: Number(match[1]), end: Number(match[2] ?? match[1]) } : null
  }
  if (locator?.type !== 'line') return null
  return { start: Number(locator.start), end: Number(locator.end ?? locator.start) }
}

function hunkText(bytes, header) {
  const lines = String(bytes).split('\n')
  const start = lines.findIndex((line) => line === header)
  if (start < 0) return null
  const next = lines.findIndex((line, index) => index > start && line.startsWith('@@'))
  return lines.slice(start, next < 0 ? undefined : next).join('\n')
}

function jsonPointerValue(bytes, pointer) {
  let value
  try { value = JSON.parse(bytes) } catch { return null }
  const tokens = String(pointer).split('/').slice(1).map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'))
  for (const token of tokens) {
    if (value === null || typeof value !== 'object' || !(token in value)) return null
    value = value[token]
  }
  return typeof value === 'string' ? value : JSON.stringify(value)
}

export function locatorContainsQuote(bytes, locator, quote) {
  const lines = String(bytes).split('\n')
  const range = lineRange(locator)
  if (range) {
    if (!Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < 1 || range.end < range.start) return false
    return lines.slice(range.start - 1, range.end).join('\n').includes(quote)
  }
  const hunk = typeof locator === 'string' && locator.startsWith('hunk:')
    ? locator.slice(5)
    : locator?.type === 'hunk' ? locator.header : null
  if (hunk) return hunkText(bytes, hunk)?.includes(quote) === true
  const pointer = typeof locator === 'string' && locator.startsWith('json:')
    ? locator.slice(5)
    : locator?.type === 'json_pointer' ? locator.pointer : null
  if (pointer) return jsonPointerValue(bytes, pointer) === quote
  return false
}
