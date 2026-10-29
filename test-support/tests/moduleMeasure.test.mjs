// Pins the measurement contract for the qa-plan-orchestrator size ratchet
// (WS0-1): physical line counting and AST-derived function spans. Every case
// here was written RED-first against the (not-yet-existing) measure.mjs.

import { describe, it, expect } from 'vitest'
import { countModuleLines, findFunctionSpans, measureModule } from '../module-measure/measure.mjs'
import { ModuleParseError } from '../module-measure/parse.mjs'

describe('countModuleLines', () => {
  it('counts physical lines including comments and imports', () => {
    const src = "import fs from 'node:fs'\n// a comment\nexport const x = 1\n"
    expect(countModuleLines(src)).toBe(3)
  })

  it('a trailing newline does not add an extra line', () => {
    expect(countModuleLines('a\nb\n')).toBe(2)
    expect(countModuleLines('a\nb')).toBe(2)
  })

  it('CRLF line endings count the same as LF', () => {
    expect(countModuleLines('a\r\nb\r\n')).toBe(2)
  })

  it('an empty string is 0 lines', () => {
    expect(countModuleLines('')).toBe(0)
  })

  it('a lone newline is 1 line', () => {
    expect(countModuleLines('\n')).toBe(1)
  })

  it('counts a leading shebang as line 1 without breaking parsing', () => {
    const src = '#!/usr/bin/env node\nexport function main() {}\n'
    expect(countModuleLines(src)).toBe(2)
    expect(() => findFunctionSpans(src, 'bin.mjs')).not.toThrow()
  })

  // acorn's line-break class matches CRLF, a bare CR, U+2028 LINE SEPARATOR,
  // and U+2029 PARAGRAPH SEPARATOR as line terminators — not just LF and
  // CRLF. countModuleLines must split on the same class acorn uses
  // internally, or the module line count and the acorn-derived function
  // spans can disagree — see the invariant below.
  it('bare CR line endings count the same as LF (matches acorn line-break class)', () => {
    const src = 'function f() {\rreturn 1\r}\r'
    expect(countModuleLines(src)).toBe(3)
  })

  it('U+2028 LINE SEPARATOR counts the same as LF', () => {
    expect(countModuleLines('a b ')).toBe(2)
  })

  it('U+2029 PARAGRAPH SEPARATOR counts the same as LF', () => {
    expect(countModuleLines('a b ')).toBe(2)
  })
})

// The property that actually matters: a function span is a sub-range of the
// module that contains it, so it can never report more lines than the module
// itself. This only holds if countModuleLines and acorn agree on what counts
// as a line break — see the reproduction in the size-ratchet CR review.
describe('invariant: no function span may exceed its module line count', () => {
  it('holds for a bare-CR-terminated module (module and function span agree: 3 lines)', () => {
    const src = 'function f() {\rreturn 1\r}\r'
    const { lines, functions } = measureModule(src, 'bare-cr.mjs')
    expect(lines).toBe(3)
    expect(functions).toHaveLength(1)
    expect(functions[0].endLine).toBe(3)
    expect(functions[0].endLine).toBeLessThanOrEqual(lines)
  })

  it('holds for U+2028 and U+2029 line terminators too', () => {
    const lineSeparator = 'function f() { return 1 } '
    const paragraphSeparator = 'function f() { return 1 } '
    for (const src of [lineSeparator, paragraphSeparator]) {
      const { lines, functions } = measureModule(src, 'sep.mjs')
      expect(functions).toHaveLength(1)
      expect(functions[0].endLine).toBeLessThanOrEqual(lines)
    }
  })
})

describe('findFunctionSpans — signature and span boundaries', () => {
  it('starts a multiline signature span at the first line of the signature, not the brace', () => {
    const src = ['function wide(', '  a,', '  b', ') {', '  return a + b', '}', ''].join('\n')
    const spans = findFunctionSpans(src, 'wide.mjs')
    expect(spans).toHaveLength(1)
    expect(spans[0]).toMatchObject({ name: 'wide', kind: 'function', startLine: 1, endLine: 6, lines: 6 })
  })

  it('measures a callback passed as a call argument as its own span', () => {
    const src = 'arr.map(function (x) {\n  return x * 2\n})\n'
    const spans = findFunctionSpans(src, 'callback.mjs')
    expect(spans).toHaveLength(1)
    expect(spans[0]).toMatchObject({ kind: 'function', startLine: 1, endLine: 3, lines: 3 })
  })

  it('measures block-bodied and expression-bodied arrow functions', () => {
    const src = ['const f = x => x + 1', 'const g = (x) => {', '  return x + 2', '}', ''].join('\n')
    const spans = findFunctionSpans(src, 'arrows.mjs')
    expect(spans).toEqual([
      expect.objectContaining({ name: 'f', kind: 'arrow', startLine: 1, endLine: 1, lines: 1 }),
      expect.objectContaining({ name: 'g', kind: 'arrow', startLine: 2, endLine: 4, lines: 3 }),
    ])
  })

  it('measures a nested arrow independently while it stays contained in the enclosing span', () => {
    const src = ['function outer() {', '  const helper = x => x + 1', '  return helper(1)', '}', ''].join('\n')
    const spans = findFunctionSpans(src, 'nested-arrow.mjs')
    expect(spans).toHaveLength(2)
    const outer = spans.find((s) => s.name === 'outer')
    const helper = spans.find((s) => s.name === 'helper')
    expect(outer).toMatchObject({ kind: 'function', startLine: 1, endLine: 4 })
    expect(helper).toMatchObject({ kind: 'arrow', startLine: 2, endLine: 2 })
    expect(helper.startLine).toBeGreaterThanOrEqual(outer.startLine)
    expect(helper.endLine).toBeLessThanOrEqual(outer.endLine)
  })

  it('measures an object-literal method', () => {
    const src = 'const obj = {\n  foo() {\n    return 1\n  }\n}\n'
    const spans = findFunctionSpans(src, 'objmethod.mjs')
    expect(spans).toHaveLength(1)
    expect(spans[0]).toMatchObject({ name: 'foo', kind: 'method', startLine: 2, endLine: 4 })
  })

  it('measures class method, getter, setter, and constructor each with the right kind', () => {
    const src = [
      'class C {',
      '  constructor() {',
      '    this.x = 1',
      '  }',
      '  method() {',
      '    return this.x',
      '  }',
      '  get value() {',
      '    return this.x',
      '  }',
      '  set value(v) {',
      '    this.x = v',
      '  }',
      '}',
      '',
    ].join('\n')
    const spans = findFunctionSpans(src, 'class.mjs')
    expect(spans).toHaveLength(4)
    expect(spans.find((s) => s.kind === 'constructor')).toMatchObject({
      name: 'constructor',
      startLine: 2,
      endLine: 4,
    })
    expect(spans.find((s) => s.kind === 'method')).toMatchObject({ name: 'method', startLine: 5, endLine: 7 })
    expect(spans.find((s) => s.kind === 'get')).toMatchObject({ name: 'value', startLine: 8, endLine: 10 })
    expect(spans.find((s) => s.kind === 'set')).toMatchObject({ name: 'value', startLine: 11, endLine: 13 })
  })

  it('measures async function, generator, and async generator, all kind function', () => {
    const src = [
      'async function fetchIt() {',
      '  return 1',
      '}',
      'function* gen() {',
      '  yield 1',
      '}',
      'async function* agen() {',
      '  yield 1',
      '}',
      '',
    ].join('\n')
    const spans = findFunctionSpans(src, 'asyncgen.mjs')
    expect(spans).toHaveLength(3)
    expect(spans.map((s) => s.name)).toEqual(['fetchIt', 'gen', 'agen'])
    spans.forEach((s) => expect(s.kind).toBe('function'))
  })

  it('measures a nested function declaration — both spans present, inner contained in outer', () => {
    const src = ['function outer() {', '  function inner() {', '    return 1', '  }', '  return inner()', '}', ''].join(
      '\n'
    )
    const spans = findFunctionSpans(src, 'nested-fn.mjs')
    expect(spans).toHaveLength(2)
    expect(spans.find((s) => s.name === 'outer')).toMatchObject({ startLine: 1, endLine: 6 })
    expect(spans.find((s) => s.name === 'inner')).toMatchObject({ startLine: 2, endLine: 4 })
  })

  it('counts comments inside a function body toward its span', () => {
    const commentLines = Array.from({ length: 10 }, (_, i) => `  // comment ${i}`).join('\n')
    const src = `function commented() {\n${commentLines}\n  return 1\n}\n`
    const spans = findFunctionSpans(src, 'commented.mjs')
    expect(spans).toHaveLength(1)
    // 1 signature line + 10 comment lines + 1 return line + 1 closing brace = 13
    expect(spans[0].lines).toBe(13)
  })

  it('excludes a comment block between two functions from both spans', () => {
    const src = [
      'function first() {',
      '  return 1',
      '}',
      '// this comment belongs to neither function',
      '// neither does this one',
      'function second() {',
      '  return 2',
      '}',
      '',
    ].join('\n')
    const spans = findFunctionSpans(src, 'between.mjs')
    expect(spans).toHaveLength(2)
    expect(spans.find((s) => s.name === 'first').endLine).toBe(3)
    expect(spans.find((s) => s.name === 'second').startLine).toBe(6)
  })

  it('produces no spans for class bodies or plain top-level statements', () => {
    const src = 'class Empty {}\nconst x = 1\nif (x) {\n  console.log(x)\n}\n'
    expect(findFunctionSpans(src, 'nofn.mjs')).toEqual([])
  })

  it('returns spans sorted by startLine then endLine', () => {
    const src = ['const a = () => 1', 'function b() {', '  return 2', '}', 'const c = () => 3', ''].join('\n')
    const spans = findFunctionSpans(src, 'sorted.mjs')
    expect(spans.map((s) => s.startLine)).toEqual([1, 2, 5])
  })
})

describe('measureModule', () => {
  it('returns filePath, lines, and functions together', () => {
    const src = 'export function foo() {\n  return 1\n}\n'
    const result = measureModule(src, 'combo.mjs')
    expect(result.filePath).toBe('combo.mjs')
    expect(result.lines).toBe(3)
    expect(result.functions).toHaveLength(1)
    expect(result.functions[0]).toMatchObject({ name: 'foo', kind: 'function', startLine: 1, endLine: 3, lines: 3 })
  })
})

describe('fail-closed on unparseable source', () => {
  it('findFunctionSpans propagates ModuleParseError — never returns []', () => {
    expect(() => findFunctionSpans('function broken( {', 'broken.mjs')).toThrow(ModuleParseError)
  })

  it('measureModule propagates ModuleParseError — never returns {functions: []}', () => {
    expect(() => measureModule('function broken( {', 'broken.mjs')).toThrow(ModuleParseError)
  })
})
