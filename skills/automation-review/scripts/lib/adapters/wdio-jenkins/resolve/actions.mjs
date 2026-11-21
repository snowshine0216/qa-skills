// Actions and expected of a TC: the it block's statement sequence as calls with their
// literal arguments, and its expect/since lines. Extraction only; the judge writes steps. Pure.
// When the object is opened in a before hook (objects.mjs `open.hook`), the hand check opens it
// there, so that hook's action calls from the open call onward (never a login) lead the list.
import { resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { chainRoot, compact, neutralize, propName, sourceText, titleText } from './ast.mjs'

const MAX_ACTIONS = 80
const MAX_ACTION_CHARS = 240
const MAX_EXPECTED_CHARS = 4000
const ASSERTION_ROOTS = new Set(['since', 'expect'])

const NESTED = Object.freeze({
  BlockStatement: (s) => s.body,
  TryStatement: (s) => [s.block, s.handler?.body, s.finalizer].filter(Boolean),
  IfStatement: (s) => [s.consequent, s.alternate].filter(Boolean),
  ForStatement: (s) => [s.body],
  ForOfStatement: (s) => [s.body],
  ForInStatement: (s) => [s.body],
  WhileStatement: (s) => [s.body],
  DoWhileStatement: (s) => [s.body],
})

const unwrap = (node) => (node?.type === 'AwaitExpression' ? unwrap(node.argument) : node)

// Expressions of a statement list, in order, through blocks but not into nested functions.
const expressionsOf = (statements) =>
  statements.flatMap((s) => {
    if (NESTED[s.type]) return expressionsOf(NESTED[s.type](s))
    if (s.type === 'ExpressionStatement') return [s.expression]
    if (s.type === 'VariableDeclaration') return s.declarations.map((d) => d.init).filter(Boolean)
    if (s.type === 'ReturnStatement' && s.argument) return [s.argument]
    return []
  })

const callsOf = (body) =>
  (body.type === 'BlockStatement' ? expressionsOf(body.body) : [body]).map(unwrap).filter((n) => n?.type === 'CallExpression')

const isAssertion = (c) => ASSERTION_ROOTS.has(chainRoot(c))

/** The it block's action calls (its calls that are not since/expect assertions), in order, capped like the action list. */
export const actionCalls = (body) => callsOf(body).filter((c) => !isAssertion(c)).slice(0, MAX_ACTIONS)

const actionText = (text, call) => {
  const callee = compact(sourceText(text, call.callee))
  if (propName(call.callee) === 'login') return `${callee}(***)`
  return neutralize(compact(sourceText(text, call))).slice(0, MAX_ACTION_CHARS)
}

const sinceCall = (node) => {
  if (node?.type !== 'CallExpression') return null
  if (node.callee.type === 'Identifier' && node.callee.name === 'since') return node
  return sinceCall(node.callee.type === 'MemberExpression' ? node.callee.object : node.callee)
}

const matcherText = (text, call) => {
  const negated = propName(call.callee.object) === 'not' ? 'not.' : ''
  return `${negated}${propName(call.callee)}(${compact(call.arguments.map((a) => sourceText(text, a)).join(', '))})`
}

const expectedText = (text, call) => {
  const since = sinceCall(call)
  const message = since ? titleText(since.arguments[0], text) : null
  if (message === null) return neutralize(compact(sourceText(text, call)))
  return neutralize(`${message} (${matcherText(text, call)})`)
}

// Screenshot comparisons (takeScreenshotByElement(el, name, description)) are the visual expectations.
const VISUAL = /^takeScreenshot/
const calleeName = (call) => (call.callee.type === 'Identifier' ? call.callee.name : propName(call.callee) ?? '')
const isVisual = (call) => VISUAL.test(calleeName(call))

const visualText = (text, call) => {
  const [, nameNode, descNode] = call.arguments
  const name = nameNode ? (titleText(nameNode, text) ?? compact(sourceText(text, nameNode))) : '?'
  const desc = descNode ? titleText(descNode, text) : null
  return neutralize(`screenshot '${name}' matches its baseline${desc ? ` (${desc})` : ''}`)
}

const capLines = (lines, max) =>
  lines.reduce((acc, line) => (acc.length + line.length + 1 > max ? acc : acc ? `${acc}\n${line}` : line), '')

// The hook's action calls from the open call (or the local-function call that leads to it) onward.
const hookCalls = (open) => {
  if (!open?.hook) return []
  const from = (open.via?.call ?? open.call).loc.start.line
  return actionCalls(open.hook.body).filter((c) => c.loc.start.line >= from && propName(c.callee) !== 'login')
}

/**
 * @param {{ open?: object }} [options] open = the open found (resolveObjects); only a hook open adds actions.
 * @returns {{ actions: Field<string[]>, expected: Field<string> }}
 */
export const resolveActions = (ctx, { open } = {}) => {
  if (ctx.reason) return { actions: unresolved(ctx.reason), expected: unresolved(ctx.reason) }
  const { text } = ctx.module
  const calls = callsOf(ctx.it.body)
  const actions = [...hookCalls(open), ...actionCalls(ctx.it.body)].slice(0, MAX_ACTIONS).map((c) => actionText(text, c))
  const expected = calls.filter((c) => isAssertion(c) || isVisual(c)).map((c) => (isVisual(c) ? visualText(text, c) : expectedText(text, c)))
  const source = ctx.source(ctx.it.line)
  return {
    actions: actions.length > 0 ? resolved(actions, source) : unresolved(`need page-object calls in the it block for [${ctx.tcId}] (none found)`),
    expected: expected.length > 0 ? resolved(capLines(expected, MAX_EXPECTED_CHARS), source) : unresolved(`need an expect/since assertion in the it block for [${ctx.tcId}] (none found)`),
  }
}
