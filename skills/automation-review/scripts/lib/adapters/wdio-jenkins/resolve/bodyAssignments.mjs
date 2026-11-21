// Changes a spec makes to a custom-app body variable before creating the app (SPEC-hand-check F1h,
// coordinator decision 2), pure. Accepted: plain `name.a.b = <value>` statements in the same statement
// list as the variable's declaration, after it and before the create call, whose value is a literal
// or a constant the evaluator resolves (literal.mjs) — recorded as { path, value, source } in source
// order. Refused (the body is not what the script sends; no setup step, a tool gap): any other touch
// of the variable anywhere in the module — a reassignment, `++` / `delete`, a computed key, a method
// call on it, passing it to a call other than the create / delete helpers, an assignment inside a
// condition, loop or function, after the create call, or of a runtime value.
import { collect, propName, walk } from './ast.mjs'
import { jsonOf } from './literal.mjs'

const FUNCTION = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration'])
const refused = (reason) => ({ refused: reason })

const rootName = (n) => (n?.type === 'MemberExpression' ? rootName(n.object) : n?.type === 'Identifier' ? n.name : null)
const calleeName = (call) => (call.callee.type === 'Identifier' ? call.callee.name : propName(call.callee))

// ['a', 'b'] for `name.a.b`; null when any key is computed.
const pathOf = (member) => {
  if (member.type === 'Identifier') return []
  if (member.type !== 'MemberExpression' || member.computed) return null
  const head = pathOf(member.object)
  return head === null ? null : [...head, member.property.name]
}

const mentions = (node, name) => collect(node, (n) => n.type === 'Identifier' && n.name === name, { skipFunctions: true }).length > 0

// Every node touching the variable (source order), with its ancestors; `allowedCalls` are the create / delete helpers.
const touchesOf = (ast, name, allowedCalls) => {
  const out = []
  walk(ast, (n, ancestors) => {
    if (n.type === 'AssignmentExpression' && rootName(n.left) === name) out.push({ kind: 'assign', node: n, ancestors })
    else if ((n.type === 'UpdateExpression' || (n.type === 'UnaryExpression' && n.operator === 'delete')) && rootName(n.argument) === name) out.push({ kind: 'other', node: n })
    else if (n.type === 'CallExpression' && rootName(n.callee) === name) out.push({ kind: 'other', node: n })
    else if (n.type === 'CallExpression' && !allowedCalls.has(calleeName(n)) && n.arguments.some((a) => !FUNCTION.has(a.type) && mentions(a, name))) out.push({ kind: 'other', node: n })
  })
  return out
}

// The statement list holding the declaration `name = <init>` and its index there.
const declarationSite = (ast, init) => {
  const found = []
  walk(ast, (n, ancestors) => {
    if (found.length === 0 && n.type === 'VariableDeclarator' && n.init === init) found.push(ancestors)
  })
  if (found.length === 0) return null
  const [ancestors] = found
  const statement = ancestors.at(-1)
  const list = ancestors.at(-2)?.body
  return Array.isArray(list) ? { list, index: list.indexOf(statement) } : null
}

const accepted = (touch, site, createLine) => {
  const statement = touch.ancestors.at(-1)
  const list = touch.ancestors.at(-2)?.body
  return touch.node.operator === '=' && statement?.type === 'ExpressionStatement' && list === site.list &&
    list.indexOf(statement) > site.index && touch.node.loc.start.line < createLine
}

/**
 * @param {{ program, scope, name, init, createLine, allowedCalls: Set<string> }} input  init = the declaration's initializer node
 * @returns {{ assignments: { path, value, source }[] } | { refused: string }}
 */
export const bodyAssignments = ({ program, scope, name, init, createLine, allowedCalls }) => {
  const ast = program.modules.get(scope.module)?.ast
  if (!ast) return { assignments: [] }
  const touches = touchesOf(ast, name, allowedCalls)
  if (touches.some((t) => t.kind !== 'assign')) return refused(`${name} is changed by a call or operator`)
  const site = touches.length > 0 ? declarationSite(ast, init) : null
  const assignments = touches.map((t) => {
    const path = pathOf(t.node.left)
    if (!site || !path?.length || !accepted(t, site, createLine)) return null
    const value = jsonOf(program, scope, t.node.right)
    return value.ok ? { path, value: value.value, source: `spec:${scope.module}@${program.sha8}:L${t.node.loc.start.line}` } : null
  })
  if (assignments.some((a) => a === null)) return refused(`${name} is changed in a way the hand check cannot repeat`)
  return { assignments }
}

