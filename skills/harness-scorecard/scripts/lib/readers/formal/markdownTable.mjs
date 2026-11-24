// One Markdown pipe table, found by its header cells. Pure. A literal pipe inside a cell is written \|,
// as in qa-test-plan's backlog parser.
const cellsOf = (line) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
  .split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'))

const isRow = (line) => line.trim().startsWith('|')
const isRule = (cells) => cells.every((cell) => /^:?-{3,}:?$/.test(cell))

// header: the exact header cells. → the body rows (arrays of cells), or null when no such table.
export const tableRows = (text, header) => {
  const lines = String(text ?? '').split('\n')
  const start = lines.findIndex((line) => isRow(line) && cellsOf(line).join('|') === header.join('|'))
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => !isRow(line))
  return (end < 0 ? rest : rest.slice(0, end)).map(cellsOf).filter((cells) => !isRule(cells))
}

