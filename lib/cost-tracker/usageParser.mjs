// Pure + I/O boundary: parse ## Usage blocks in markdown and usage_<stage>.json sidecars.

import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'

const KEY_MAP = {
  input_tokens: 'input',
  output_tokens: 'output',
  cache_read_tokens: 'cache_read',
  cache_creation_tokens: 'cache_creation',
}

function emptyTokens() {
  return { input: 0, output: 0, cache_read: 0, cache_creation: 0 }
}

export function parseUsageBlock(markdown) {
  const usageIdx = markdown.search(/^## Usage\s*$/m)
  if (usageIdx === -1) return null
  const afterHeading = markdown.indexOf('\n', usageIdx) + 1
  const rest = markdown.slice(afterHeading)
  const nextHeadingMatch = rest.match(/^## /m)
  const section = nextHeadingMatch ? rest.slice(0, nextHeadingMatch.index) : rest
  const out = emptyTokens()
  for (const line of section.split('\n')) {
    const lineMatch = line.match(/^- (\w+):\s*(-?\d+)\s*$/)
    if (!lineMatch) continue
    const mapped = KEY_MAP[lineMatch[1]]
    if (mapped) out[mapped] = Number(lineMatch[2])
  }
  return out
}

export function parseUsageSidecar(raw) {
  let obj
  try { obj = JSON.parse(raw) } catch { return null }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null
  const out = emptyTokens()
  for (const [k, mapped] of Object.entries(KEY_MAP)) {
    if (typeof obj[k] === 'number') out[mapped] = obj[k]
  }
  return out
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
