import { parseStorageBlocks } from './storageAssertions.mjs'

const HEADER = Object.freeze({
  'requirement id': 'requirementId',
  requirementid: 'requirementId',
  behavior: 'behavior',
  surface: 'surface',
  configuration: 'configuration',
  data: 'data',
  upgrade: 'upgrade',
})

function listed(value) {
  return Array.isArray(value) ? value : []
}

export function headerKey(value) {
  return HEADER[String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')] ?? null
}

function requiredHeaders(keys) {
  return keys.includes('requirementId') && keys.includes('behavior')
}

function cellValue(value) {
  const text = String(value ?? '').trim()
  return text.length > 0 ? text : ''
}

export function normalizeRequirementRow(values, locator) {
  const requirementId = cellValue(values.requirementId)
  const behavior = cellValue(values.behavior)
  if (!requirementId || !behavior) return { skipped: true, reason: 'missing-id-or-behavior' }
  const data = cellValue(values.data)
  const upgrade = cellValue(values.upgrade)
  return {
    skipped: false,
    row: {
      requirementId,
      behaviorId: behavior,
      behavior,
      surface: cellValue(values.surface) || 'unknown',
      configuration: cellValue(values.configuration) || 'unknown',
      dataUpgrade: {
        data: data || 'unknown',
        upgrade: upgrade || 'unknown',
      },
      requiredDimensions: ['surface', 'configuration'],
      sourceLocator: locator,
    },
  }
}

function markdownRows(text) {
  const lines = String(text ?? '').split(/\r?\n/)
  const rows = []
  for (let index = 0; index < lines.length - 2; index += 1) {
    if (!lines[index].includes('|') || !/^\s*\|?\s*:?-{3,}/.test(lines[index + 1])) continue
    const keys = lines[index].replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => headerKey(cell))
    if (!requiredHeaders(keys)) continue
    for (let row = index + 2; row < lines.length; row += 1) {
      if (!lines[row].includes('|')) break
      const cells = lines[row].replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
      const values = Object.fromEntries(keys.map((key, cell) => [key, cells[cell] ?? '']))
      rows.push(normalizeRequirementRow(values, { kind: 'table-row', index: row }))
    }
    break
  }
  return rows
}

function adfText(node) {
  if (!node || typeof node !== 'object') return ''
  if (typeof node.text === 'string') return node.text
  return listed(node.content).map(adfText).join('')
}

function adfRows(doc) {
  const tables = []
  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'table') tables.push(node)
    listed(node.content).forEach(walk)
  }
  walk(doc)
  return tables.flatMap((table) => {
    const tableRows = listed(table.content).filter((node) => node.type === 'tableRow')
    if (tableRows.length < 2) return []
    const keys = listed(tableRows[0].content).map((cell) => headerKey(adfText(cell)))
    if (!requiredHeaders(keys)) return []
    return tableRows.slice(1).map((row, index) => {
      const cells = listed(row.content).map(adfText)
      const values = Object.fromEntries(keys.map((key, cell) => [key, cells[cell] ?? '']))
      return normalizeRequirementRow(values, { kind: 'adf-table-row', index })
    })
  })
}

function storageRows(storage) {
  const parsed = parseStorageBlocks({ storage })
  if (parsed.status !== 'ok') return []
  const tables = []
  const walk = (nodes) => {
    for (const node of listed(nodes)) {
      if (node.name === 'table') tables.push(node)
      if (node.children) walk(node.children)
    }
  }
  walk(parsed.blocks)
  return tables.flatMap((table) => {
    const tableRows = []
    const visit = (nodes) => {
      for (const node of listed(nodes)) {
        if (node.name === 'tr') tableRows.push(node)
        if (node.children) visit(node.children)
      }
    }
    visit(table.children)
    if (tableRows.length < 2) return []
    const cellsOf = (row) => listed(row.children).filter((node) => node.name === 'th' || node.name === 'td')
    const keys = cellsOf(tableRows[0]).map((cell) => headerKey(cell.text))
    if (!requiredHeaders(keys)) return []
    return tableRows.slice(1).map((row, index) => {
      const cells = cellsOf(row)
      const values = Object.fromEntries(keys.map((key, cell) => [key, String(cells[cell]?.text ?? '').trim()]))
      return normalizeRequirementRow(values, { kind: 'storage-table-row', start: row.start, end: row.end, index })
    })
  })
}

function structuredRows(content) {
  const provenance = content?.provenance
  if (!provenance?.sourceDigest || !provenance?.tableLocator) return { unavailable: true }
  return listed(content.rows).map((row, index) => normalizeRequirementRow(row, {
    kind: 'structured-row', index, tableLocator: provenance.tableLocator,
  }))
}

export function extractRequirementRows(source = {}) {
  const representation = source.representation
  const content = source.content
  if (representation === 'prose') return { rows: [], reason: 'structured-requirement-inventory-unavailable' }
  if (representation === 'markdown-table') return { rows: markdownRows(content) }
  if (representation === 'adf-table') return { rows: adfRows(content) }
  if (representation === 'storage-table') return { rows: storageRows(content) }
  if (representation === 'structured-inventory') {
    const extracted = structuredRows(content)
    if (extracted.unavailable) return { rows: [], reason: 'structured-requirement-inventory-unavailable' }
    return { rows: extracted }
  }
  return { rows: [], reason: 'structured-requirement-inventory-unavailable' }
}
