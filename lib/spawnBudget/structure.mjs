// Locating the four things the gate reasons about: spec calls, hooks, helper
// definitions, and which helpers each of those can see.
//
// Helper visibility is the reason this file exists. `runStageRetry.test.mjs`
// reaches SEVEN spawns through two `describe`-scoped helpers, all of them
// perfectly bounded at 15000 — so the file looks clean to any check that reads
// `it()` bodies only, and it timed out at 30877ms against a 30000ms budget.

import { calleeRootName, FUNCTION_TYPES, isFunction, walk } from './ast.mjs'

const SPEC_NAMES = new Set(['it', 'test'])
const HOOK_NAMES = new Set(['beforeEach', 'beforeAll', 'afterEach', 'afterAll'])

// The chain of scopes a node sits in, outermost (Program) first. A helper is
// visible from a body exactly when the helper's own scope appears in this chain.
const scopeChain = (ancestors, self) => [...ancestors.filter((a) => a.type === 'Program' || isFunction(a)), self]

const enclosingScope = (ancestors) =>
  [...ancestors].reverse().find((a) => isFunction(a) || a.type === 'Program') ?? ancestors[0]

const functionArgument = (call) => call.arguments.find((arg) => FUNCTION_TYPES.has(arg.type))

// `const run = (…) => …` and `function run(…) {…}` — the two shapes this repo's
// test helpers are written in. An anonymous callback is NOT a helper: it has no
// call site to credit, so it is scanned where it is written instead.
const namedFunctionOf = (node) => {
  if (node.type === 'FunctionDeclaration' && node.id?.type === 'Identifier') return { name: node.id.name, fn: node }
  if (node.type !== 'VariableDeclarator' || node.id?.type !== 'Identifier') return null
  return node.init && FUNCTION_TYPES.has(node.init.type) ? { name: node.id.name, fn: node.init } : null
}

export const isNamedHelperDefinition = (node) => namedFunctionOf(node) !== null

export const collectStructure = (ast) => {
  const specCalls = new Map()
  const hooks = []
  const helpers = []

  walk(ast, (node, ancestors) => {
    const named = namedFunctionOf(node)
    if (named) helpers.push({ ...named, scope: enclosingScope(ancestors), chain: scopeChain(ancestors, named.fn) })
    if (node.type !== 'CallExpression') return undefined
    const name = calleeRootName(node.callee)
    if (SPEC_NAMES.has(name)) specCalls.set(node, { call: node, ancestors })
    else if (HOOK_NAMES.has(name) && node.callee.type === 'Identifier') hooks.push({ kind: name, call: node, ancestors })
    return undefined
  })

  return { specs: outermostSpecs(specCalls), hooks: withFunction(hooks), helpers }
}

// `it.each(table)(name, fn)` is TWO nested calls that both root at `it`. Only the
// outer one is the spec; crediting the inner one too would double-count, and
// stopping at the inner one — which is what the old block matcher did — misses
// the spec body entirely.
const outermostSpecs = (specCalls) => {
  const inner = new Set([...specCalls.keys()].map((call) => call.callee))
  return [...specCalls.values()].filter(({ call }) => !inner.has(call)).flatMap(({ call, ancestors }) => {
    const fn = functionArgument(call)
    return fn ? [{ call, fn, chain: scopeChain(ancestors, fn) }] : []
  })
}

const withFunction = (hooks) =>
  hooks.flatMap(({ kind, call, ancestors }) => {
    const fn = functionArgument(call)
    return fn ? [{ kind, call, fn, chain: scopeChain(ancestors, fn) }] : []
  })

// Innermost declaration of a name wins, so a describe-scoped helper shadows a
// module-level one of the same name rather than silently merging with it.
export const visibleHelpers = (helpers, chain) => {
  const visible = new Map()
  for (const scope of chain) {
    for (const helper of helpers) if (helper.scope === scope) visible.set(helper.name, helper)
  }
  return visible
}
