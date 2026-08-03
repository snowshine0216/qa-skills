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

// #7 attribution: pull the records a given unit captured out of the SHARED strategy-test
// findings.jsonl, keyed by the `unit_id` tag the executor stamps on each finding. This is
// race-safe — a filter on unit_id is independent of append ordering, unlike a before/after
// count delta, which misattributes one lane's findings to another under parallel lanes.
// Untagged and malformed lines are skipped (the shared store is the source of truth for
// the consolidated headline; per-unit attribution is best-effort).
export async function readSharedFindingsForUnit(sharedFindingsPath, unitId) {
  let raw
  try {
    raw = await readFile(sharedFindingsPath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const owned = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    let rec
    try { rec = JSON.parse(line) } catch { continue }
    if (rec && rec.unit_id === unitId) owned.push(rec)
  }
  return owned
}

// #8 report: format the "Findings captured" section so the CONSOLIDATED findings.jsonl
// count is the authoritative headline, with per-unit rows as attribution detail. When the
// two disagree (consolidated > sum of attributed rows) the untagged remainder is flagged
// explicitly, rather than the report silently trusting a per-unit count that reads 0 while
// a populated findings.jsonl sits next to it.
export function formatFindingsSection({ rows = [], consolidatedCount = 0 } = {}) {
  const attributed = rows.reduce((sum, r) => sum + (r.count ?? 0), 0)
  if (consolidatedCount === 0 && rows.length === 0) return '0 findings captured\n\nReconciliation: reconciled'

  const parts = [`Total findings captured (consolidated): ${consolidatedCount}`]
  if (rows.length > 0) {
    const table = rows.map(r => `| ${r.item} | ${r.type} | ${r.count} |`).join('\n')
    parts.push(`| Item | Type | Findings Captured |\n|------|------|-------------------|\n${table}`)
  }
  const untagged = consolidatedCount - attributed
  if (untagged > 0) {
    parts.push(
      `> Reconciliation: ${untagged} finding(s) in the consolidated findings.jsonl were captured `
      + 'without a resolvable unit_id tag and are not attributed to a unit above.',
    )
  }
  return parts.join('\n\n')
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
