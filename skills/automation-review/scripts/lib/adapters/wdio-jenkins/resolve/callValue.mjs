// Static calls for evaluate.mjs (SPEC-hand-check F1h), pure. Never executes code.
//   - a call of a function value of the saved sources (an arrow / function expression or a function
//     declaration, held by a const, an export or a default export, async included) whose body is ONE
//     returned expression, optionally after `const <name> = <expr>;` locals (`(a) => ({…})`,
//     `{ const p = a.x; return …; }`, `{ try { return …; } catch … }`): that expression evaluated with
//     the parameters bound to the call's arguments (a missing argument is `undefined`, or the
//     parameter's default) and the locals bound to their initializers. Any other statement (a second
//     return, an assignment, a `let`, a condition) is computed at runtime: the caller's `runtime`.
//   - `[a, b, c].join(sep)` on an array literal of joinable values (pieces.mjs);
//   - the test repo's `api/urlParser.js` default export applied to `browser.options.baseUrl`: the base
//     URL marked parsed (urlOpen.mjs checks urlParser leaves the case's base URL unchanged).
// `evaluate` is passed in (explicit dependency, no import cycle).
import { propName } from './ast.mjs'
import { joinedPieces, joinedValue } from './pieces.mjs'

const URL_PARSER_MODULE = '/api/urlParser.js'

const isConstLocal = (s) => s.type === 'VariableDeclaration' && s.kind === 'const' &&
  s.declarations.every((d) => d.id.type === 'Identifier' && d.init)

// { expr, locals: [[name, init]] } of a function's one returned expression, or null.
const returnedExpression = (fn) => {
  if (fn.body.type !== 'BlockStatement') return { expr: fn.body, locals: [] }
  const statements = fn.body.body
  const last = statements.at(-1)
  const head = statements.slice(0, -1)
  if (!last || !head.every(isConstLocal)) return null
  const locals = head.flatMap((s) => s.declarations.map((d) => [d.id.name, d.init]))
  if (last.type === 'ReturnStatement' && last.argument) return { expr: last.argument, locals }
  const tried = last.type === 'TryStatement' ? last.block.body : []
  return tried.length === 1 && tried[0].type === 'ReturnStatement' && head.length === 0 ? { expr: tried[0].argument, locals } : null
}

/** [name, binding] of a parameter for a call's argument (absent: the default, else `undefined`), or null for a pattern. */
export const paramBinding = (param, arg, callerScope, fnScope) => {
  if (param.type === 'Identifier') return [param.name, arg ? { node: arg, scope: callerScope } : { undef: true }]
  if (param.type === 'AssignmentPattern' && param.left.type === 'Identifier') {
    return [param.left.name, arg ? { node: arg, scope: callerScope } : { node: param.right, scope: fnScope }]
  }
  return null
}

const isUrlParser = (callee) => callee.node.params.length === 1 && String(callee.scope.module).endsWith(URL_PARSER_MODULE)

const urlParserValue = (input, runtime) => (input.kind === 'base' ? { kind: 'base', parsed: true } : runtime)

const joinValue = ({ program, scope, node, depth, evaluate, runtime }) => {
  const items = node.callee.object.elements
  const separator = node.arguments.length === 0 ? { kind: 'lit', value: ',' } : evaluate(program, scope, node.arguments[0], {}, depth + 1)
  if (items.some((e) => !e || e.type === 'SpreadElement') || separator.kind !== 'lit' || typeof separator.value !== 'string') return runtime
  const pieces = joinedPieces(items.map((e) => evaluate(program, scope, e, {}, depth + 1)), separator.value)
  return pieces ? joinedValue(pieces, { line: node.loc.start.line, module: scope.module }) : runtime
}

const isArrayJoin = (node) => node.callee.type === 'MemberExpression' && propName(node.callee) === 'join' && node.callee.object.type === 'ArrayExpression'

/** The value of a call: the function's one returned expression with its parameters and locals bound, else `runtime`. */
export const callValue = (input) => {
  const { program, scope, node, depth, evaluate, runtime } = input
  if (isArrayJoin(node)) return joinValue(input)
  const callee = evaluate(program, scope, node.callee, {}, depth + 1)
  if (callee.kind !== 'fn' || node.arguments.some((a) => a.type === 'SpreadElement')) return runtime
  if (isUrlParser(callee)) return urlParserValue(evaluate(program, scope, node.arguments[0], {}, depth + 1), runtime)
  const body = returnedExpression(callee.node)
  const bindings = callee.node.params.map((p, i) => paramBinding(p, node.arguments[i], scope, callee.scope))
  if (!body || bindings.some((b) => b === null)) return runtime
  // Locals carry no scope: they are looked up from the function's own scope (params and earlier locals).
  const locals = body.locals.map(([name, init]) => [name, { node: init }])
  const fnScope = { ...callee.scope, frames: [{ decls: new Map([...bindings, ...locals]), top: false }, ...callee.scope.frames] }
  return evaluate(program, fnScope, body.expr, {}, depth + 1)
}
