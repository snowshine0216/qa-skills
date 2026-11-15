// GitHub-style markdown tables → { header, rows: [{ cells, line }] } (1-based line numbers). Pure.
const isRow = (line) => /^\s*\|/.test(line)
const isSeparator = (line) => /^\s*\|\s*:?-{2,}/.test(line)
const cellsOf = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())

export const markdownTables = (text) => {
  const lines = String(text ?? '').split('\n')
  return lines.reduce((tables, line, i) => {
    if (!isRow(line) || !isSeparator(lines[i + 1] ?? '') || (i > 0 && isRow(lines[i - 1]))) return tables
    const rows = []
    for (let j = i + 2; j < lines.length && isRow(lines[j]); j += 1) rows.push({ cells: cellsOf(lines[j]), line: j + 1 })
    return [...tables, { header: cellsOf(line).map((h) => h.toLowerCase()), rows }]
  }, [])
}
