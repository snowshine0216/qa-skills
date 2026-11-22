// Local functions and their parameters, pure. A local function is one a scope declares by name (the
// it block, a describe or the module: frames innermost first); calling it binds each parameter to
// the call's argument in the caller's scope (an absent argument: the default value where the
// function is defined, else `undefined`; a destructured parameter: unknown, so a name it declares
// never falls through to an outer binding of the same name).
import { FUNCTION_TYPES } from './ast.mjs'
import { paramBinding } from './callValue.mjs'

/** The local function a scope declares by a name: { fn, scope } with the scope it is defined in, or null. */
export const localFunction = (scope, name) => {
  const index = scope.frames.findIndex((f) => f.decls.has(name))
  const node = index >= 0 ? scope.frames[index].decls.get(name).node : null
  return node && FUNCTION_TYPES.has(node.type) ? { fn: node, scope: { ...scope, frames: scope.frames.slice(index) } } : null
}

// The names a destructuring pattern declares.
const patternNames = (p) => {
  if (!p) return []
  if (p.type === 'Identifier') return [p.name]
  if (p.type === 'AssignmentPattern') return patternNames(p.left)
  if (p.type === 'RestElement') return patternNames(p.argument)
  if (p.type === 'ArrayPattern') return p.elements.flatMap(patternNames)
  return p.type === 'ObjectPattern' ? p.properties.flatMap((q) => patternNames(q.type === 'RestElement' ? q : q.value)) : []
}

const unknownBindings = (p) => patternNames(p).map((name) => [name, {}])

/** A frame binding a function's parameters to a call's arguments (args evaluated in callerScope). */
export const paramsFrame = (fn, args, callerScope, fnScope) => ({
  decls: new Map(fn.params.flatMap((p, i) => {
    const bound = paramBinding(p, args[i], callerScope, fnScope)
    return bound ? [bound] : unknownBindings(p)
  })),
  top: false,
})

/** A frame where every parameter of a function is unknown (a callback some runtime code calls). */
export const unknownParamsFrame = (fn) => ({ decls: new Map(fn.params.flatMap(unknownBindings)), top: false })
