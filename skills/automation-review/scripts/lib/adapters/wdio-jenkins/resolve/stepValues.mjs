// Step values (SPEC-hand-check F1f): the members of spec / constants objects that the it block's
// action calls pass as arguments (`libraryPage.openDossier(consts.testedDossier.name)`), each
// with its literal value from the saved sources:
//   { expr: 'consts.testedDossier.name', value: Field }   value resolved (string, number, boolean)
//                                                         or unresolved with the evaluator's reason.
// Only members rooted at a spec const or an import that evaluates to an object or a module are
// listed: page objects and `browsers.*` are runtime values, whole objects are not step values, and
// credential paths (password, secret, token, credentials) and login calls are never listed. Pure.
import { resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { actionCalls } from './actions.mjs'
import { FUNCTION_TYPES, chainRoot, collect, neutralize, propName } from './ast.mjs'
import { evaluate, exprText, sourceOf } from './evaluate.mjs'

const MAX_VALUES = 24
const SENSITIVE = /pass|secret|token|credential/i
const SCALAR = new Set(['string', 'number', 'boolean'])

// Outermost member expressions of an argument: not a callee, not the object of a longer member.
const isOutermostMember = (n, ancestors) => {
  if (n.type !== 'MemberExpression') return false
  const parent = ancestors.at(-1)
  if (parent?.type === 'MemberExpression' && parent.object === n) return false
  return !(parent?.type === 'CallExpression' && parent.callee === n)
}

const membersOf = (call) => call.arguments
  .filter((arg) => !FUNCTION_TYPES.has(arg.type))
  .flatMap((arg) => collect(arg, isOutermostMember, { skipFunctions: true }))

const rootIsConstant = (program, scope, node) => {
  const root = chainRoot(node)
  if (!root) return false
  const val = evaluate(program, scope, { type: 'Identifier', name: root })
  return val.kind === 'obj' || val.kind === 'ns'
}

const valueOf = (program, scope, node, expr) => {
  const val = evaluate(program, scope, node)
  if (val.kind === 'lit' && SCALAR.has(typeof val.value)) return resolved(typeof val.value === 'string' ? neutralize(val.value) : val.value, sourceOf(program, val))
  if (val.kind === 'unknown') return unresolved(neutralize(`need ${expr} (${val.reason})`))
  return null
}

const entryOf = (program, scope) => (node) => {
  const expr = exprText(program, scope, node)
  if (SENSITIVE.test(expr) || !rootIsConstant(program, scope, node)) return null
  const value = valueOf(program, scope, node, expr)
  return value ? { expr, value } : null
}

const firstOfEach = (entries) => entries.filter((e, i) => entries.findIndex((x) => x.expr === e.expr) === i)

/** @returns {{ stepValues?: { expr, value: Field }[] }} empty object when the it block passes none. */
export const resolveStepValues = (ctx) => {
  if (ctx.reason) return {}
  const calls = actionCalls(ctx.it.body).filter((c) => propName(c.callee) !== 'login')
  const entries = calls.flatMap(membersOf).map(entryOf(ctx.program, ctx.scope)).filter(Boolean)
  const values = firstOfEach(entries).slice(0, MAX_VALUES)
  return values.length > 0 ? { stepValues: values } : {}
}
