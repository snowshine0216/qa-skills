const INLINE = new Set(['strong', 'b', 'em', 'i', 'code', 'span', 'a', 'br'])
const BLOCK = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td'])
const VOID = new Set(['br'])
const ENTITIES = Object.freeze({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })
const TAG = /<!--[\s\S]*?-->|<\/?([A-Za-z][\w:.-]*)([^>]*?)(\/?)\s*>/g

const utf8At = (text, index) => Buffer.byteLength(text.slice(0, index), 'utf8')

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, spec) => {
    if (spec[0] !== '#') {
      const key = spec.toLowerCase()
      return Object.hasOwn(ENTITIES, key) ? ENTITIES[key] : match
    }
    const code = spec[1] === 'x' || spec[1] === 'X' ? Number.parseInt(spec.slice(2), 16) : Number(spec.slice(1))
    return Number.isFinite(code) && code >= 1 && code <= 0x10ffff ? String.fromCodePoint(code) : match
  })
}

function headerKey(value) {
  const normalized = String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  if (normalized === 'id') return 'id'
  if (normalized === 'assertion') return 'assertion'
  if (normalized === 'expected result' || normalized === 'expectedresult') return 'expected'
  return normalized
}

function walk(nodes, visit) {
  for (const node of nodes ?? []) {
    visit(node)
    if (node.children?.length) walk(node.children, visit)
  }
}

function closeBlock(stack, key, end, blocks, limitations) {
  const node = stack.at(-1)
  if (!node || node.name !== key) {
    return { status: 'unsupported-format', reason: 'malformed-nesting', blocks: [], limitations }
  }
  stack.pop()
  const closed = { ...node, end }
  if (stack.length === 0) blocks.push(closed)
  else {
    const parent = stack.at(-1)
    stack[stack.length - 1] = { ...parent, children: [...parent.children, closed] }
  }
  return null
}

export function parseStorageBlocks({
  storage, maxBytes = 8 * 1024 * 1024, maxBlocks = 10000,
} = {}) {
  const source = String(storage ?? '')
  if (Buffer.byteLength(source, 'utf8') > maxBytes) {
    return { status: 'unsupported-format', reason: 'content-limit', blocks: [], limitations: [] }
  }
  const blocks = []
  const limitations = []
  const stack = []
  let skip = 0
  let skipName = null
  let cursor = 0
  const appendText = (value) => {
    if (!value || skip > 0 || stack.length === 0) return
    const top = stack.at(-1)
    stack[stack.length - 1] = { ...top, text: `${top.text}${decodeEntities(value)}` }
  }
  for (const match of source.matchAll(TAG)) {
    if (blocks.length + limitations.length > maxBlocks) {
      return { status: 'unsupported-format', reason: 'content-limit', blocks: [], limitations: [] }
    }
    appendText(source.slice(cursor, match.index))
    cursor = match.index + match[0].length
    if (match[0].startsWith('<!--')) continue
    const name = match[1]
    const key = name.toLowerCase()
    const closing = match[0].startsWith('</')
    const selfClose = match[3] === '/' || VOID.has(key)
    if (skip > 0) {
      if (name === skipName) skip += closing ? -1 : selfClose ? 0 : 1
      continue
    }
    if (INLINE.has(key) || selfClose) continue
    if (!BLOCK.has(key)) {
      if (!closing) {
        skip = 1
        skipName = name
      }
      limitations.push({
        kind: 'unsupported-macro', name: key,
        locator: { start: utf8At(source, match.index), end: utf8At(source, cursor) },
      })
      continue
    }
    if (closing) {
      const failed = closeBlock(stack, key, utf8At(source, cursor), blocks, limitations)
      if (failed) return failed
      continue
    }
    stack.push({ name: key, start: utf8At(source, match.index), text: '', children: [] })
  }
  appendText(source.slice(cursor))
  if (stack.length > 0) {
    return { status: 'unsupported-format', reason: 'malformed-nesting', blocks: [], limitations }
  }
  return { status: 'ok', blocks, limitations }
}

function tableAssertions(blocks, planIdentity) {
  const tables = []
  walk(blocks, (node) => { if (node.name === 'table') tables.push(node) })
  return tables.flatMap((table) => {
    const rows = []
    walk(table.children, (node) => { if (node.name === 'tr') rows.push(node) })
    if (rows.length < 2) return []
    const cellsOf = (row) => (row.children ?? []).filter((node) => node.name === 'th' || node.name === 'td')
    const keys = cellsOf(rows[0]).map((cell) => headerKey(cell.text))
    if (!keys.includes('assertion') || !keys.includes('expected')) return []
    return rows.slice(1).flatMap((row) => {
      const cells = cellsOf(row)
      const values = Object.fromEntries(keys.map((key, index) => [key, String(cells[index]?.text ?? '').trim()]))
      if (!values.assertion || !values.expected) return []
      return [{
        assertionId: values.id || `loc:table-row:${row.start}:${row.end}`,
        title: values.assertion, expectedResult: values.expected, planIdentity,
        locator: { kind: 'table-row', start: row.start, end: row.end }, evidenceIds: [],
      }]
    })
  })
}

function headingAssertions(blocks, planIdentity) {
  const assertions = []
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]
    if (!/^h[1-6]$/.test(block.name)) continue
    const heading = /^([A-Z][A-Z0-9_-]*):\s+(.+)$/.exec(String(block.text ?? '').trim())
    if (!heading) continue
    let expected = null
    let end = block.end
    for (let next = index + 1; next < blocks.length; next += 1) {
      const node = blocks[next]
      if (/^h[1-6]$/.test(node.name)) break
      for (const text of [node.text, ...(node.children ?? []).map((child) => child.text)]) {
        const match = /Expected result:\s*(.+)/i.exec(String(text ?? ''))
        if (match) {
          expected = match[1].trim()
          end = node.end
        }
      }
    }
    if (!expected) continue
    assertions.push({
      assertionId: heading[1], title: heading[2], expectedResult: expected, planIdentity,
      locator: { kind: 'heading-section', start: block.start, end }, evidenceIds: [],
    })
  }
  return assertions
}

export function extractStorageAssertions({
  blocks = [], limitations = [], planIdentity = {}, status = 'ok',
} = {}) {
  if (status !== 'ok') return { extractionStatus: 'unsupported-format', assertions: [], limitations }
  return {
    extractionStatus: 'extracted',
    assertions: [...tableAssertions(blocks, planIdentity), ...headingAssertions(blocks, planIdentity)],
    limitations,
  }
}
