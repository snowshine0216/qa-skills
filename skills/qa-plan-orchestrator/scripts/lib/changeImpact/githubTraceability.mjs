// PURE: live Generator-visible rows from a Phase 1 github_traceability_* table.
// Recorded `open` and `merged` states are visible. Frozen catalog eligibility
// is a different module and is not used here.
import { TRACEABILITY_COLUMNS, exactTraceabilityTable } from '../context/traceabilityRowContract.mjs'

const VISIBLE_STATES = new Set(['open', 'merged'])

export function parseGithubTraceabilityRows(text) {
  const table = exactTraceabilityTable(text)
  if (!table) return []
  return table.rows.map((cells) => Object.fromEntries(
    TRACEABILITY_COLUMNS.map((name, index) => [name, cells[index] ?? '']),
  ))
}

export function generatorVisibleTraceabilityRows(text) {
  return parseGithubTraceabilityRows(text).filter((row) => (
    VISIBLE_STATES.has(String(row.state ?? '').trim().toLowerCase())
  ))
}
