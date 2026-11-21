// Delegated it bodies (SPEC-hand-check F1h), pure. An it block may hand its work to a function:
//   it('[TC84221] …', async () => runWithCleanState(dossier3CleanState, runTC84221))
//   await runWithCleanState(state, async () => { … })      await runTC1()
// When the it body is that ONE statement calling a plain function (an identifier callee, not a
// page-object method), it is replaced by the body of the function it runs: a local function it
// calls directly, or the local functions and inline functions it passes as arguments (the state
// objects beside them are not run). One level; the result is the it block's effective body (a
// BlockStatement of the original statement nodes, so source lines and texts stay those of the
// spec). A body of several statements keeps its helper calls as they are. No delegate → unchanged.
import { FUNCTION_TYPES } from './ast.mjs'

const unwrap = (n) => (n?.type === 'AwaitExpression' ? unwrap(n.argument) : n)

const statementsOf = (body) => (body.type === 'BlockStatement'
  ? body.body
  : [{ type: 'ExpressionStatement', expression: body, start: body.start, end: body.end, loc: body.loc }])

const callOf = (statement) => {
  const expr = statement.type === 'ExpressionStatement' ? statement.expression : statement.type === 'ReturnStatement' ? statement.argument : null
  const call = unwrap(expr)
  return call?.type === 'CallExpression' && call.callee.type === 'Identifier' ? call : null
}

const localFunction = (scope, name) => {
  const node = scope.frames.find((f) => f.decls.has(name))?.decls.get(name).node
  return node && FUNCTION_TYPES.has(node.type) ? node : null
}

const delegatesOf = (call, scope) => {
  const own = localFunction(scope, call.callee.name)
  if (own) return [own]
  return call.arguments.flatMap((a) => (FUNCTION_TYPES.has(a.type) ? [a] : a.type === 'Identifier' ? [localFunction(scope, a.name)].filter(Boolean) : []))
}

/**
 * @param body the it block's function body
 * @param scope its scope (frames innermost first: the it block, the describes, the module)
 * @returns {{ body, delegates: object[] }} delegates = the function nodes inlined (their locals join the scope)
 */
export const inlineDelegates = (body, scope) => {
  const statements = statementsOf(body)
  const call = statements.length === 1 ? callOf(statements[0]) : null
  const delegates = call ? delegatesOf(call, scope) : []
  if (delegates.length === 0) return { body, delegates }
  return { body: { type: 'BlockStatement', body: delegates.flatMap((fn) => statementsOf(fn.body)), start: body.start, end: body.end, loc: body.loc }, delegates }
}
