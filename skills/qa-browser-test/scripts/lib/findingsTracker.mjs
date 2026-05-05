// Pure I/O helpers for counting strategy-test finding records and shaping
// per-subagent annotations the orchestrator persists to meta files.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function countFindings(strategyTestRunDir) {
  let raw
  try {
    raw = await readFile(join(strategyTestRunDir, 'findings.jsonl'), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return 0
    throw error
  }
  return raw.split('\n').filter(line => line.trim()).length
}

export function deltaFindings(before, after) {
  const diff = (after ?? 0) - (before ?? 0)
  return diff > 0 ? diff : 0
}

export function buildFindingsAnnotation({ before, after, label }) {
  return {
    findings_before: before ?? 0,
    findings_after: after ?? 0,
    findings_captured: deltaFindings(before, after),
    label,
  }
}

const CACHE_FILE = '.findings_before'

export async function writeFindingsBeforeCache(unitDir, count) {
  await writeFile(join(unitDir, CACHE_FILE), String(count), 'utf8')
}

export async function readFindingsBeforeCache(unitDir) {
  let raw
  try { raw = await readFile(join(unitDir, CACHE_FILE), 'utf8') } catch { return 0 }
  const n = Number(raw.trim())
  return Number.isFinite(n) && n >= 0 ? n : 0
}
