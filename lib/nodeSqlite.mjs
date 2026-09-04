import { createRequire } from 'node:module'

const SQLITE_EXPERIMENTAL = 'SQLite is an experimental feature'
const require = createRequire(import.meta.url)

let cached

function warningText(warning) {
  return typeof warning === 'string' ? warning : String(warning?.message ?? warning)
}

export function loadNodeSqlite() {
  if (cached) return cached
  const previous = process.emitWarning
  process.emitWarning = (warning, ...rest) => {
    if (warningText(warning).includes(SQLITE_EXPERIMENTAL)) return
    return previous.call(process, warning, ...rest)
  }
  try {
    cached = require('node:sqlite')
    return cached
  } finally {
    process.emitWarning = previous
  }
}
