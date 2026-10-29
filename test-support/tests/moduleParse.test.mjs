// Pins the fail-closed contract of the acorn parse wrapper (WS0-1). Every
// downstream measurement depends on this: a syntax error must surface as a
// named, located ModuleParseError — never a partial AST, never a swallow.

import { describe, it, expect } from 'vitest'
import { parseModuleSource, ModuleParseError } from '../module-measure/parse.mjs'

describe('parseModuleSource — happy path', () => {
  it('parses valid ESM source into a Program AST', () => {
    const ast = parseModuleSource('export function foo() { return 1 }\n', 'valid.mjs')
    expect(ast.type).toBe('Program')
  })

  it('parses a leading shebang without throwing', () => {
    const source = '#!/usr/bin/env node\nexport function main() {}\n'
    const ast = parseModuleSource(source, 'with-shebang.mjs')
    expect(ast.type).toBe('Program')
  })
})

describe('parseModuleSource — fails closed on a syntax error', () => {
  it('throws ModuleParseError naming the file path', () => {
    const badSource = 'function broken( {\n  return 1\n}\n'
    let caught
    try {
      parseModuleSource(badSource, '/repo/skills/qa-plan-orchestrator/scripts/lib/broken.mjs')
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(ModuleParseError)
    expect(caught.filePath).toBe('/repo/skills/qa-plan-orchestrator/scripts/lib/broken.mjs')
    expect(caught.message).toContain('/repo/skills/qa-plan-orchestrator/scripts/lib/broken.mjs')
  })

  it('carries the parser line/column diagnostic and the original cause', () => {
    const badSource = 'function broken( {\n  return 1\n}\n'
    let caught
    try {
      parseModuleSource(badSource, 'broken.mjs')
    } catch (error) {
      caught = error
    }
    expect(typeof caught.line).toBe('number')
    expect(typeof caught.column).toBe('number')
    expect(caught.cause).toBeInstanceOf(Error)
    expect(caught.message).toContain(String(caught.line))
  })

  it('never returns a partial AST for unparseable source — it always throws', () => {
    expect(() => parseModuleSource('const x = ;', 'bad.mjs')).toThrow(ModuleParseError)
  })
})
