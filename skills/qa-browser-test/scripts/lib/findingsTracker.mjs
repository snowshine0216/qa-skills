// Pure I/O helpers for counting strategy-test finding records and shaping
// per-subagent annotations the orchestrator persists to meta files.
import { readFile } from 'node:fs/promises'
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
