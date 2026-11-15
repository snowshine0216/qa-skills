// Minimal, dependency-free HTML table extraction for the Review Bot's own report pages. Pure.
// Not a general HTML parser: it relies on those pages using plain <table>/<tr>/<th>/<td> markup.
const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', mdash: '—', ndash: '–', middot: '·', hellip: '…', rarr: '→' }

const decode = (text) =>
  text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)

export const htmlText = (html) => decode(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()

// Scripts, styles and embedded images carry no review data and can be megabytes long.
export const withoutNoise = (html) =>
  String(html)
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<img\b[^>]*>/gi, ' ')
    .replace(/data:[^"')\s]{64,}/g, 'data:')

const cellsOf = (tr) =>
  [...tr.matchAll(/<(t[hd])\b([^>]*)>([\s\S]*?)<\/\1>/gi)].map(([, tag, attrs, inner]) => ({
    header: tag.toLowerCase() === 'th',
    span: Number(attrs.match(/rowspan\s*=\s*["']?(\d+)/i)?.[1] ?? 1),
    text: htmlText(inner),
  }))

// A first cell with rowspan fills the next rows; a row one cell short (no rowspan markup) is
// treated the same way, which is how some pages render merged class cells.
const fillRows = (rows, width) =>
  rows.reduce((acc, cells) => {
    const carry = acc.carry && acc.carry.left > 0 ? acc.carry : null
    const filled = carry && cells.length === width - 1 ? [{ ...carry.cell, span: 1 }, ...cells]
      : !carry && acc.last && cells.length === width - 1 ? [{ ...acc.last, span: 1 }, ...cells] : cells
    const head = filled[0]
    const nextCarry = filled === cells && head?.span > 1 ? { cell: head, left: head.span - 1 } : carry ? { ...carry, left: carry.left - 1 } : null
    return { out: [...acc.out, filled.map((c) => c.text)], carry: nextCarry, last: head }
  }, { out: [], carry: null, last: null }).out

const tableOf = (tableHtml, heading) => {
  const rows = [...tableHtml.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map(([tr]) => cellsOf(tr)).filter((cells) => cells.length)
  const headerIndex = rows.findIndex((cells) => cells.every((c) => c.header))
  const headers = headerIndex >= 0 ? rows[headerIndex].map((c) => c.text) : (rows[0] ?? []).map((c) => c.text)
  const body = rows.slice(headerIndex >= 0 ? headerIndex + 1 : 1)
  return { heading, headers, rows: fillRows(body, headers.length) }
}

// One pass over <h2> and <table> blocks in document order.
// → [{ heading (nearest preceding <h2> text or null), headers: [text], rows: [[text]] }]
export const extractTables = (html) =>
  [...withoutNoise(html).matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>|<table\b[\s\S]*?<\/table>/gi)].reduce((acc, m) =>
    m[1] !== undefined ? { ...acc, heading: htmlText(m[1]) } : { ...acc, tables: [...acc.tables, tableOf(m[0], acc.heading)] },
  { heading: null, tables: [] }).tables
