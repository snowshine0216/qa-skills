// Pure + I/O boundary: parse ## Usage blocks in markdown and usage_<stage>.json sidecars.

import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'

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

export async function collectUsageReports(runDir, { stageFiles }) {
  const reports = []
  for (const [stage, relPath] of Object.entries(stageFiles)) {
    const abs = join(runDir, relPath)
    let raw
    try { raw = await readFile(abs, 'utf8') } catch { continue }
    if (extname(relPath) === '.json') {
      const tokens = parseUsageSidecar(raw)
      if (tokens) reports.push({ stage, attempt: 1, tokens, source: 'usage.json' })
    } else {
      const tokens = parseUsageBlock(raw)
      if (tokens) reports.push({ stage, attempt: 1, tokens, source: 'block' })
    }
  }
  return reports
}

function normalizeCandidate(candidate, fallbackEstimate) {
  if (typeof candidate === 'string') return { path: candidate, estimate: fallbackEstimate }
  return {
    path: candidate.path,
    estimate: candidate.estimate !== false,
  }
}

function normalizeStageFileEntry(entry, stageKey) {
  if (typeof entry === 'string') {
    return { stage: stageKey, candidates: [normalizeCandidate(entry, true)], attempt: 1 }
  }

  if (Array.isArray(entry?.candidates)) {
    return {
      stage: entry.stage || stageKey,
      candidates: entry.candidates.map((candidate) => normalizeCandidate(candidate, false)),
      attempt: Number(entry.attempt || 1),
    }
  }

  return {
    stage: entry.stage || stageKey,
    candidates: [normalizeCandidate(entry.path, true)],
    attempt: Number(entry.attempt || 1),
  }
}

function parseUsageCandidate(relPath, raw, { allowAgentUsageBlocks = true, estimator }) {
  if (extname(relPath) === '.json') {
    const tokens = parseUsageSidecar(raw)
    return tokens ? { tokens, source: 'usage.json' } : null
  }

  const parsed = parseUsageBlock(raw)
  if (parsed) return { tokens: parsed, source: 'block' }

  if (allowAgentUsageBlocks !== false) {
    const agentParsed = parseAgentUsageBlock(raw)
    if (agentParsed) return { tokens: agentParsed, source: 'agent_usage' }
  }

  if (typeof estimator === 'function') {
    return { tokens: estimator(raw, { role: 'output' }), source: 'estimated' }
  }

  return null
}

export async function collectUsageReportsWithFallback(runDir, {
  stageFiles,
  estimator,
  allowAgentUsageBlocks = true,
  onWarning = () => {},
}) {
  const reports = []

  for (const [stageKey, entry] of Object.entries(stageFiles)) {
    const normalized = normalizeStageFileEntry(entry, stageKey)

    for (const candidate of normalized.candidates) {
      const abs = join(runDir, candidate.path)
      let raw

      try {
        raw = await readFile(abs, 'utf8')
      } catch {
        continue
      }

      const isObjectCandidate = typeof entry?.candidates?.[0] === 'object'

      const parsed = parseUsageCandidate(candidate.path, raw, {
        allowAgentUsageBlocks,
        estimator: candidate.estimate ? estimator : undefined,
      })

      if (parsed) {
        reports.push({ stage: normalized.stage, attempt: normalized.attempt, ...parsed })
        break
      } else if (!candidate.estimate && !isObjectCandidate) {
        // strict string-candidate mode: warn and stop on first readable-but-malformed file
        onWarning(`[cost-tracker] malformed usage artifact: ${candidate.path}`)
        break
      }
      // object candidate with estimate:false and no parse result → fall through to next candidate
    }
  }

  return reports
}
