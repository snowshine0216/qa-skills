// Thin acorn wrapper for the qa-plan-orchestrator size ratchet (WS0-1). Fails
// closed: a syntax error becomes a ModuleParseError naming the file and
// location — never a partial/empty AST, never a swallowed error. Every
// downstream measurement (measure.mjs) depends on this: a silent skip here
// would let an unmeasured, possibly-oversized file read as compliant.

import { parse } from 'acorn'

/** Thrown by parseModuleSource when `source` fails to parse. A plain value —
 * no mutable state beyond the fields Error itself already carries. */
export class ModuleParseError extends Error {
  constructor(filePath, line, column, cause) {
    super(`Failed to parse ${filePath}:${line}:${column} — ${cause.message}`)
    this.name = 'ModuleParseError'
    this.filePath = filePath
    this.line = line
    this.column = column
    this.cause = cause
  }
}

/**
 * Parses `source` (the contents of `filePath`) into an acorn ESTree AST.
 * Throws ModuleParseError — never returns a partial AST — on a syntax error.
 */
export function parseModuleSource(source, filePath) {
  try {
    return parse(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true })
  } catch (error) {
    const line = error?.loc?.line ?? null
    const column = error?.loc?.column ?? null
    throw new ModuleParseError(filePath, line, column, error)
  }
}
