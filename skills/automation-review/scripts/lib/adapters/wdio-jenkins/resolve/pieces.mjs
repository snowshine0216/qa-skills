// Strings joined from constants and run-environment values (SPEC-hand-check F1h), pure. A piece is
// { text } (a string or number constant), { ci: 'username' } (`browsers.params.credentials.username`)
// or { base: true, parsed? } (`browser.options.baseUrl`, `parsed` once the test repo's urlParser ran on
// it). Joined pieces are a plain string constant (`lit`) when every piece is text, else an
// `envTemplate` { pieces, line, module } that account.mjs (CI user) or urlOpen.mjs (base URL) fills
// from the console. Adjacent text pieces are merged.
const SCALAR = new Set(['string', 'number'])

/** The pieces of one evaluated value, or null when it is not a joinable part. */
export const piecesOf = (val) => {
  if (val.kind === 'lit' && SCALAR.has(typeof val.value)) return [{ text: String(val.value) }]
  if (val.kind === 'ci' && val.field === 'username') return [{ ci: 'username' }]
  if (val.kind === 'base') return [{ base: true, ...(val.parsed ? { parsed: true } : {}) }]
  if (val.kind === 'envTemplate') return val.pieces
  return null
}

const merged = (pieces) => pieces.reduce((acc, p) => {
  const last = acc.at(-1)
  return p.text !== undefined && last?.text !== undefined ? [...acc.slice(0, -1), { text: last.text + p.text }] : [...acc, p]
}, [])

/** Joined pieces as a value at a source position ({ line, module } + the literal meta). */
export const joinedValue = (pieces, { line, module, meta = {} }) => {
  if (pieces.every((p) => p.text !== undefined)) {
    return { kind: 'lit', value: pieces.map((p) => p.text).join(''), line, module, chain: meta.chain ?? null, key: meta.key ?? null, holder: meta.holder ?? null }
  }
  return { kind: 'envTemplate', pieces: merged(pieces), line, module }
}

/** The pieces of several values joined with a separator (Array.prototype.join), or null. */
export const joinedPieces = (vals, separator = '') => {
  const lists = vals.map(piecesOf)
  if (lists.some((l) => l === null)) return null
  return lists.flatMap((l, i) => (i === 0 || separator === '' ? l : [{ text: separator }, ...l]))
}
