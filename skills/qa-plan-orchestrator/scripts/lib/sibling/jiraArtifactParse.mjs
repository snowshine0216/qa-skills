// Pure Jira-artifact field parser (spec §4, plan Task 1).
//
// Matches pipe-table rows by first-cell prefix (case-insensitive), not by
// heading text — so it works across every observed heading variant
// (`## Core Fields`, `## Summary Fields`, `## Metadata`, or none at all).
// Never mutates its `text` input; always returns new values.

const ABSENT_VALUES = new Set(['none', 'n/a', 'na', '-', '—', ''])

const JIRA_KEY_RE = /^[A-Za-z][A-Za-z0-9]*-\d+$/

// Strip a single layer of surrounding matching quotes.
function stripSurroundingQuotes(cell) {
  const trimmed = cell.trim()
  const first = trimmed[0]
  const last = trimmed[trimmed.length - 1]
  const isQuotePair = (first === '"' && last === '"') || (first === "'" && last === "'")
  if (isQuotePair && trimmed.length >= 2) return trimmed.slice(1, -1)
  return trimmed
}

// Undo common Markdown backslash-escaping (\_ \* \[ \] \\ etc).
function unescapeMarkdown(cell) {
  return cell.replace(/\\([\\`*_{}[\]()#+.!~-])/g, '$1')
}

function cleanCell(rawCell) {
  return unescapeMarkdown(stripSurroundingQuotes(rawCell.trim())).trim()
}

function isAbsent(cleanedCell) {
  return ABSENT_VALUES.has(cleanedCell.toLowerCase())
}

// Split a comma-separated cell into trimmed values, deduped case-insensitively
// while preserving first-seen casing and order.
function splitList(cleanedCell) {
  const seen = new Set()
  const result = []
  for (const part of cleanedCell.split(',')) {
    const value = part.trim()
    if (!value) continue
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(value)
  }
  return result
}

// Split a Markdown pipe-table row into trimmed cells, dropping the leading/
// trailing empty cells produced by the outer `|` delimiters.
function splitRow(line) {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|')) return null
  const parts = trimmed.split('|')
  if (parts.length && parts[0].trim() === '') parts.shift()
  if (parts.length && parts[parts.length - 1].trim() === '') parts.pop()
  return parts.map((cell) => cell.trim())
}

const FIELD_TARGETS = new Set(['summary', 'labels', 'components'])

export function parseJiraIssueFields(text) {
  const found = {}
  const lines = String(text ?? '').split('\n')
  for (const line of lines) {
    const cells = splitRow(line)
    if (!cells || cells.length < 2) continue
    const fieldName = cells[0].trim().toLowerCase()
    if (!FIELD_TARGETS.has(fieldName)) continue
    if (fieldName in found) continue // first occurrence wins
    found[fieldName] = cleanCell(cells[1])
  }

  const summaryCell = found.summary
  const labelsCell = found.labels
  const componentsCell = found.components

  return {
    summary: summaryCell === undefined || isAbsent(summaryCell) ? null : summaryCell,
    labels: labelsCell === undefined || isAbsent(labelsCell) ? [] : splitList(labelsCell),
    components: componentsCell === undefined || isAbsent(componentsCell) ? [] : splitList(componentsCell),
  }
}

const CHILD_HEADING_RE = /^#{2,3}\s+(?:Child Story:\s*)?([A-Za-z][A-Za-z0-9]*-\d+)\s*[—-]\s*(.+?)\s*$/

function isSeparatorRow(line) {
  return /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes('-')
}

// Find markdown tables whose header row names a "key" column and a "summary"
// column (in any position) and extract [key, summary] pairs from data rows.
function extractChildTableEntries(lines) {
  const entries = []
  for (let i = 0; i < lines.length; i += 1) {
    const headerCells = splitRow(lines[i])
    if (!headerCells || headerCells.length < 2) continue
    if (!isSeparatorRow(lines[i + 1] || '')) continue
    const keyIdx = headerCells.findIndex((c) => c.trim().toLowerCase() === 'key')
    const summaryIdx = headerCells.findIndex((c) => c.trim().toLowerCase() === 'summary')
    if (keyIdx === -1 || summaryIdx === -1) continue

    let row = i + 2
    while (row < lines.length) {
      const dataCells = splitRow(lines[row])
      if (!dataCells) break
      const key = (dataCells[keyIdx] || '').trim()
      const summary = dataCells[summaryIdx]
      if (JIRA_KEY_RE.test(key) && summary !== undefined) {
        entries.push({ line: row, summary: cleanCell(summary) })
      }
      row += 1
    }
  }
  return entries
}

function extractChildHeadingEntries(lines) {
  const entries = []
  lines.forEach((line, index) => {
    const match = CHILD_HEADING_RE.exec(line)
    if (match) entries.push({ line: index, summary: cleanCell(match[2]) })
  })
  return entries
}

export function parseRelatedChildSummaries(text) {
  const lines = String(text ?? '').split('\n')
  const entries = [...extractChildHeadingEntries(lines), ...extractChildTableEntries(lines)].sort(
    (a, b) => a.line - b.line,
  )

  const seen = new Set()
  const result = []
  for (const entry of entries) {
    if (seen.has(entry.summary)) continue
    seen.add(entry.summary)
    result.push(entry.summary)
  }
  return result
}
