// Module line count + function spans for the qa-plan-orchestrator size
// ratchet (WS0-1). Pure — no I/O, no logging. Parsing failures are never
// caught here: they propagate from parse.mjs so an unparseable file can never
// read as a zero-function, compliant module.

import { parseModuleSource } from './parse.mjs'

const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'])

// The same line-break class acorn uses internally (see acorn's `lineBreak`
// regex). Splitting on anything narrower — e.g. LF/CRLF only — lets a module
// line count disagree with the acorn-derived function spans measured from
// the same source, which can make a function span report more lines than
// the module that contains it.
const LINE_BREAK = /\r\n?|[\n\u2028\u2029]/

/** Counts physical source lines, including comments and imports. A file with
 * and without a single trailing newline report the identical count; CRLF,
 * bare CR, U+2028, and U+2029 all count the same as LF. */
export function countModuleLines(source) {
  if (source === '') return 0
  const lines = source.split(LINE_BREAK)
  if (lines[lines.length - 1] === '') lines.pop()
  return lines.length
}

/**
 * Parses `source` and returns every function span it contains, sorted by
 * startLine then endLine. Propagates ModuleParseError on a syntax error.
 */
export function findFunctionSpans(source, filePath) {
  const ast = parseModuleSource(source, filePath)
  return collectFunctionSpans(ast)
}

/** Module line count + function spans together. Propagates ModuleParseError
 * on a syntax error — never returns `{ functions: [] }` for unparseable
 * source. */
export function measureModule(source, filePath) {
  return {
    filePath,
    lines: countModuleLines(source),
    functions: findFunctionSpans(source, filePath),
  }
}

function collectFunctionSpans(root) {
  return visitNode(root, null, null).sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine)
}

// Generic recursive walk: visits every own property whose value is an object
// with a string `type` (an AST node), and every array element likewise. This
// never depends on a hand-written table of which node types have which
// children, so it cannot miss a node type — including deeply nested arrows,
// callbacks, and class members. `parent`/`propKey` carry just enough context
// (the immediate structural parent and which of its properties we descended
// through) to name and classify a function node when we find one.
function visitNode(node, parent, propKey) {
  const ownSpan = FUNCTION_TYPES.has(node.type) ? [functionSpanFor(node, parent, propKey)] : []
  const childSpans = Object.entries(node)
    .filter(([key]) => key !== 'loc')
    .flatMap(([key, value]) => visitValue(value, node, key))
  return [...ownSpan, ...childSpans]
}

function visitValue(value, parent, propKey) {
  if (Array.isArray(value)) return value.flatMap((item) => visitValue(item, parent, propKey))
  if (isAstNode(value)) return visitNode(value, parent, propKey)
  return []
}

const isAstNode = (value) => value !== null && typeof value === 'object' && typeof value.type === 'string'

function functionSpanFor(node, parent, propKey) {
  const startLine = node.loc.start.line
  const endLine = node.loc.end.line
  return {
    name: resolveName(node, parent, propKey),
    kind: resolveKind(node, parent, propKey),
    startLine,
    endLine,
    lines: endLine - startLine + 1,
  }
}

// kind: MethodDefinition.kind and object-literal getter/setter Property.kind
// already spell 'constructor'|'method'|'get'|'set' exactly per the ESTree
// spec; a shorthand method Property carries method:true with kind:'init'
// instead, so that case is checked explicitly.
function resolveKind(node, parent, propKey) {
  if (parent?.type === 'MethodDefinition' && propKey === 'value') return parent.kind
  if (parent?.type === 'Property' && propKey === 'value') {
    if (parent.kind === 'get') return 'get'
    if (parent.kind === 'set') return 'set'
    if (parent.method) return 'method'
  }
  return node.type === 'ArrowFunctionExpression' ? 'arrow' : 'function'
}

// name: declaration name, variable name for an assigned function/arrow,
// property/method key, or '<anonymous>' — checked in that priority order so a
// named function expression assigned to a variable reports the variable name
// (`const bar = function baz() {}` -> 'bar').
function resolveName(node, parent, propKey) {
  if ((parent?.type === 'MethodDefinition' || parent?.type === 'Property') && propKey === 'value') {
    return keyName(parent.key, parent.computed)
  }
  if (parent?.type === 'VariableDeclarator' && propKey === 'init' && parent.id?.type === 'Identifier') {
    return parent.id.name
  }
  if (node.id?.type === 'Identifier') return node.id.name
  return '<anonymous>'
}

function keyName(key, computed) {
  if (computed) return '<anonymous>'
  if (key.type === 'Identifier') return key.name
  if (key.type === 'Literal') return String(key.value)
  return '<anonymous>'
}
