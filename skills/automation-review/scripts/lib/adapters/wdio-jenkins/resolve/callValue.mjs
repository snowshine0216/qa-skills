// Static calls and operators for evaluate.mjs (SPEC-hand-check F1h), pure. Never executes code.
//   - a call of a function value of the saved sources (an arrow / function expression or a function
//     declaration, held by a const or an export) whose body is ONE returned expression
//     (`(a) => ({…})`, `{ return …; }`, `{ try { return …; } catch … }`): that expression evaluated
//     with the parameters bound to the call's arguments (a missing argument is `undefined`, or the
//     parameter's default). A body with any other statement (a second return, an assignment, a
//     local) is computed at runtime: the caller's `runtime` value.
//   - a template literal of constants (`${a}${b}`), and one that joins the CI user
//     (`${browsers.params.credentials.username}…`: kind `ciTemplate`, resolved by account.mjs);
//   - `c ? a : b`, `a || b`, `a ?? b`, `a && b` on a constant left side or test.
// `evaluate` is passed in (explicit dependency, no import cycle).
const SCALAR = new Set(['string', 'number'])

const returnedExpression = (fn) => {
  if (fn.body.type !== 'BlockStatement') return fn.body
  const [only, ...rest] = fn.body.body
  if (!only || rest.length > 0) return null
  if (only.type === 'ReturnStatement') return only.argument
  const tried = only.type === 'TryStatement' ? only.block.body : []
  return tried.length === 1 && tried[0].type === 'ReturnStatement' ? tried[0].argument : null
}

const paramBinding = (param, arg, callerScope, fnScope) => {
  if (param.type === 'Identifier') return [param.name, arg ? { node: arg, scope: callerScope } : { undef: true }]
  if (param.type === 'AssignmentPattern' && param.left.type === 'Identifier') {
    return [param.left.name, arg ? { node: arg, scope: callerScope } : { node: param.right, scope: fnScope }]
  }
  return null
}

/** The value of a call: the function's one returned expression with its parameters bound, else `runtime`. */
export const callValue = ({ program, scope, node, depth, evaluate, runtime }) => {
  const callee = evaluate(program, scope, node.callee, {}, depth + 1)
  if (callee.kind !== 'fn' || node.arguments.some((a) => a.type === 'SpreadElement')) return runtime
  const body = returnedExpression(callee.node)
  const bindings = callee.node.params.map((p, i) => paramBinding(p, node.arguments[i], scope, callee.scope))
  if (!body || bindings.some((b) => b === null)) return runtime
  const fnScope = { ...callee.scope, frames: [{ decls: new Map(bindings), top: false }, ...callee.scope.frames] }
  return evaluate(program, fnScope, body, {}, depth + 1)
}

const isPart = (p) => (p.kind === 'lit' && SCALAR.has(typeof p.value)) || (p.kind === 'ci' && p.field === 'username')

/** A template literal with expressions: a string constant, a `ciTemplate`, or unknown. */
export const templateValue = ({ program, scope, node, meta, depth, evaluate, runtime }) => {
  const parts = node.expressions.map((e) => evaluate(program, scope, e, {}, depth + 1))
  if (!parts.every(isPart)) return runtime
  const pieces = node.quasis.flatMap((q, i) => [
    { text: q.value.cooked },
    ...(i < parts.length ? [parts[i].kind === 'ci' ? { ci: 'username' } : { text: String(parts[i].value) }] : []),
  ])
  const at = { line: node.loc.start.line, module: scope.module }
  if (pieces.some((p) => p.ci)) return { kind: 'ciTemplate', pieces, ...at }
  return { kind: 'lit', value: pieces.map((p) => p.text).join(''), ...at, chain: meta.chain ?? null, key: meta.key ?? null, holder: meta.holder ?? null }
}

const LOGICAL = Object.freeze({
  '||': (left) => Boolean(left),
  '&&': (left) => !left,
  '??': (left) => left !== null && left !== undefined,
})

/** `c ? a : b` and `a || b` / `a && b` / `a ?? b` decided on a constant test or left side. */
export const choiceValue = ({ program, scope, node, meta, depth, evaluate, runtime }) => {
  const isConditional = node.type === 'ConditionalExpression'
  const decide = evaluate(program, scope, isConditional ? node.test : node.left, isConditional ? {} : meta, depth + 1)
  if (decide.kind !== 'lit') return runtime
  if (isConditional) return evaluate(program, scope, decide.value ? node.consequent : node.alternate, meta, depth + 1)
  const keepLeft = LOGICAL[node.operator]?.(decide.value)
  if (keepLeft === undefined) return runtime
  return keepLeft ? decide : evaluate(program, scope, node.right, meta, depth + 1)
}
