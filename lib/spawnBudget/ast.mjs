// AST plumbing for the spawn-budget gate (lib/spawnTimeoutBudget.mjs).
//
// The gate used to work on the token stream, matching `it(` / `spawnSync(` with
// regexes and balancing parens by hand. That model is what hid its worst misses:
// a token stream cannot tell a helper definition from a helper call, cannot tell
// which `describe` a helper belongs to, and stopped an `it.each([...])(...)`
// block at the close of the TABLE — so the spec body was never scanned at all.
//
// Parsing properly costs nothing here (acorn is already a dependency) and makes
// every one of those distinctions free. It also retires three regex hazards for
// nothing: parens in string literals, `it(` inside a template literal, and
// comment text that reads like code are all just nodes, or absent, in an AST.

import { parse } from 'acorn'

export const parseSource = (src) => parse(src, { ecmaVersion: 'latest', sourceType: 'module' })

// Positional bookkeeping is not part of the tree's shape.
const POSITION_KEYS = new Set(['type', 'start', 'end', 'loc', 'range'])

export const childNodes = (node) =>
  Object.keys(node).flatMap((key) => {
    if (POSITION_KEYS.has(key)) return []
    const value = node[key]
    if (Array.isArray(value)) return value.filter((v) => v && typeof v.type === 'string')
    return value && typeof value.type === 'string' ? [value] : []
  })

export const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'])

export const isFunction = (node) => FUNCTION_TYPES.has(node.type)

// Depth-first walk handing each node its ancestor chain, outermost first.
// Returning false from `visit` prunes that subtree.
export const walk = (node, visit, ancestors = []) => {
  if (visit(node, ancestors) === false) return
  const next = [...ancestors, node]
  for (const child of childNodes(node)) walk(child, visit, next)
}

// The identifier a call's callee chain bottoms out at: `it` for `it`, `it.each`,
// and `it.each(table)` alike. This is what makes the curried `it.each` form
// visible — its callee is itself a CallExpression, which an `it`/`test`
// identifier match skips.
export const calleeRootName = (callee) => {
  if (!callee) return null
  if (callee.type === 'Identifier') return callee.name
  if (callee.type === 'MemberExpression') return calleeRootName(callee.object)
  if (callee.type === 'CallExpression') return calleeRootName(callee.callee)
  return null
}

// A bare `spawnSync(...)`-shaped callee. Deliberately NOT the root-name form:
// `child_process.spawnSync(...)` and `helpers.run(...)` are member calls this
// gate does not model, and reading them as bare calls would invent findings.
export const plainCalleeName = (callee) => (callee?.type === 'Identifier' ? callee.name : null)

export const lineOf = (src, index) => src.slice(0, index).split('\n').length

export const sourceOf = (src, node) => src.slice(node.start, node.end).trim()
