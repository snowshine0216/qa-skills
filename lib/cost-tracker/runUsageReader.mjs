import { readFile } from 'node:fs/promises'

const NUMERIC_FIELDS = [
  'input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens',
  'total_tokens', 'tool_uses', 'duration_ms',
]

function legacyToCanonical(legacy) {
  const totals = { total_tokens_scope: 'legacy' }
  for (const f of NUMERIC_FIELDS) totals[f] = Number(legacy[f] ?? 0)
  return {
    requested: true,
    captured_keys: [],
    missing_keys: [],
    coverage_status: totals.total_tokens > 0 ? 'partial' : 'not_reported',
    breakdown_status: 'total_only',
    totals,
    source: 'legacy_top_level',
  }
}

export async function readCanonicalRunUsage(absPath) {
  let raw
  try {
    raw = await readFile(absPath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    throw new Error(`malformed JSON in run_usage.json: ${error.message}`)
  }
  if (!parsed.totals) return legacyToCanonical(parsed)
  const source = parsed.source || 'run_usage.json'
  return { ...parsed, source }
}
