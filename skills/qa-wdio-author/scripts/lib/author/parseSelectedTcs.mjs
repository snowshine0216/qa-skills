// PURE: Selected TCs table from frozen automation_plan.md text.
// The table is the source of truth (approve-as-written). xmlId is unbracketed.

const present = (value) => String(value ?? '').trim()

function stripSurrounding(value, open, close) {
  const trimmed = present(value)
  if (trimmed.length >= 2 && trimmed.startsWith(open) && trimmed.endsWith(close)) {
    return trimmed.slice(open.length, trimmed.length - close.length).trim()
  }
  return trimmed
}

const stripSurroundingBackticks = (value) => stripSurrounding(value, '`', '`')
const stripSurroundingBrackets = (value) => stripSurrounding(value, '[', ']')

function splitPipeCells(line) {
  const trimmed = present(line)
  if (!trimmed.startsWith('|')) return null
  return trimmed.split('|').slice(1, -1).map((cell) => cell.trim())
}

function isSeparatorRow(cells) {
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell.replace(/\s/g, '')))
}

function isAtxHeading(line) {
  return /^##\s+\S/.test(present(line))
}

function isSelectedTcsHeading(line) {
  return /^##\s+Selected TCs\b/i.test(present(line))
}

function selectedTcsLines(markdown) {
  const lines = String(markdown ?? '').split(/\r?\n/)
  const start = lines.findIndex(isSelectedTcsHeading)
  if (start < 0) return []
  const after = lines.slice(start + 1)
  const end = after.findIndex(isAtxHeading)
  return end < 0 ? after : after.slice(0, end)
}

function headerIndex(header, name) {
  const needle = name.toLowerCase()
  return header.findIndex((cell) => stripSurroundingBackticks(cell).toLowerCase() === needle)
}

function parseBindRoles(cell) {
  const raw = present(cell)
  if (!raw) return []
  return raw.split(',').map((part) => stripSurroundingBackticks(part)).filter(Boolean)
}

function firstPipeTable(lines) {
  for (let i = 0; i < lines.length - 1; i += 1) {
    const header = splitPipeCells(lines[i])
    const separator = splitPipeCells(lines[i + 1])
    if (!header || !separator || !isSeparatorRow(separator)) continue
    const rows = []
    for (let j = i + 2; j < lines.length; j += 1) {
      const cells = splitPipeCells(lines[j])
      if (!cells || isSeparatorRow(cells)) break
      rows.push(cells)
    }
    return { header, rows }
  }
  return null
}

function cellAt(header, cells, name) {
  const index = headerIndex(header, name)
  if (index < 0) return ''
  return cells[index] ?? ''
}

function rowFromCells(header, cells) {
  const text = (name) => stripSurroundingBackticks(cellAt(header, cells, name))
  const xmlId = stripSurroundingBrackets(text('XML id'))
  const spec = text('Spec')
  if (!xmlId || !spec) return null
  return {
    prefix: text('Prefix'),
    xmlId,
    maps: text('Maps'),
    spec,
    user: text('User'),
    bindRoles: parseBindRoles(cellAt(header, cells, 'Bind roles')),
    why: text('Why'),
  }
}

/**
 * Pure: parse the Selected TCs markdown table from automation_plan.md text.
 *
 * @param {string} markdown
 * @returns {Array<{
 *   prefix: string,
 *   xmlId: string,
 *   maps: string,
 *   spec: string,
 *   user: string,
 *   bindRoles: string[],
 *   why: string,
 * }>}
 */
export function parseSelectedTcs(markdown) {
  const table = firstPipeTable(selectedTcsLines(markdown))
  if (!table) return []
  if (headerIndex(table.header, 'XML id') < 0 || headerIndex(table.header, 'Spec') < 0) {
    return []
  }
  return table.rows.flatMap((cells) => {
    const row = rowFromCells(table.header, cells)
    return row ? [row] : []
  })
}
