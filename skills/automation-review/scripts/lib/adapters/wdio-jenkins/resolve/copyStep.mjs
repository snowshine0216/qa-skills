// One runtime REST copy of a TC (SPEC-hand-check, Clarified 2026-11-22: runtime REST copies), pure.
// `const copy = await copyOf(source, 'TC10')` where copyOf is a local function whose body calls
//   <client>.copyObject({ id: <source>.id, numericType, name, folderId[, projectId] })
// on a client the script made with `createOwnedObjectRestClient({ credentials, projectId })` (an import
// of api/objectManagement/ownedObjectRest.js; in the it block or a before hook) becomes
//   { step: { recipe: 'object.copy', args: { as, sourceId, sourceName?, numericType, projectId, folderId,
//             name: { text, epochMs } }, source }, client: { node, scope, name } }
// The values come from the constants evaluation (evaluate.mjs). The name is a string constant or a
// template of constants that may end with `${Date.now()}` (epochMs: hand-setup appends the epoch ms).
// Anything else → null (a tool gap, never a guess).
import { GUID_PATTERN } from '../../../../../../../lib/qa-review/index.mjs'
import { collect, propName } from './ast.mjs'
import { localsFrame } from './context.mjs'
import { evaluate, memberValue } from './evaluate.mjs'
import { localFunction, paramsFrame } from './params.mjs'

const CLIENT_FACTORY = 'createOwnedObjectRestClient'
const CLIENT_MODULE = '/ownedObjectRest.js'
const MAX_HOPS = 8

const unwrap = (n) => (n?.type === 'AwaitExpression' ? unwrap(n.argument) : n)
const property = (obj, key) => (obj?.type === 'ObjectExpression' ? obj.properties.find((p) => p.type === 'Property' && !p.computed && (p.key.name ?? p.key.value) === key)?.value ?? null : null)

const declared = (scope, name) => {
  const index = scope.frames.findIndex((f) => f.decls.has(name))
  return index < 0 ? null : { binding: scope.frames[index].decls.get(name), scope: { ...scope, frames: scope.frames.slice(index) } }
}

/**
 * What an expression stands for, following plain identifier bindings (locals, parameters bound to the
 * caller's arguments): { node, scope, name } with name the last identifier on the way; node null when
 * that identifier is declared without a value (`let appId;`) or has no binding.
 */
export const originOf = (scope, node, name = null, hops = 0) => {
  const n = unwrap(node)
  if (n?.type !== 'Identifier' || hops > MAX_HOPS) return { node: n ?? null, scope, name }
  const found = declared(scope, n.name)
  if (!found || found.binding.undef || !found.binding.node) return { node: null, scope, name: n.name }
  return originOf(found.binding.scope ?? found.scope, found.binding.node, n.name, hops + 1)
}

const lit = (program, scope, node, test) => {
  const v = node ? evaluate(program, scope, node) : { kind: 'unknown' }
  return v.kind === 'lit' && test(v.value) ? v.value : null
}
const isGuid = (v) => typeof v === 'string' && GUID_PATTERN.test(v)
const isType = (v) => Number.isInteger(v) && v > 0
const isText = (v) => typeof v === 'string' || typeof v === 'number'

const isDateNow = (n) => n?.type === 'CallExpression' && n.arguments.length === 0 && n.callee.type === 'MemberExpression' &&
  n.callee.object.type === 'Identifier' && n.callee.object.name === 'Date' && propName(n.callee) === 'now'

// { text, epochMs } of the copy's name, or null.
const nameOf = (program, scope, node) => {
  const { node: n, scope: at } = originOf(scope, node)
  if (n?.type !== 'TemplateLiteral') {
    const text = lit(program, at, n, (v) => typeof v === 'string')
    return text === null ? null : { text, epochMs: false }
  }
  const epochMs = isDateNow(n.expressions.at(-1)) && n.quasis.at(-1).value.cooked === ''
  const fixed = epochMs ? n.expressions.slice(0, -1) : n.expressions
  const values = fixed.map((e) => lit(program, at, e, isText))
  if (values.some((v) => v === null)) return null
  return { text: n.quasis.slice(0, fixed.length + 1).map((q, i) => `${q.value.cooked}${i < values.length ? values[i] : ''}`).join(''), epochMs }
}

const factoryCall = (scope, node) => {
  const call = unwrap(node)
  const imp = call?.type === 'CallExpression' && call.callee.type === 'Identifier' ? scope.imports[call.callee.name] : null
  return imp?.imported === CLIENT_FACTORY && String(imp.module).endsWith(CLIENT_MODULE) ? call : null
}

const assigned = (body, name) => collect(body, (n) => n.type === 'AssignmentExpression' && n.operator === '=' && n.left.type === 'Identifier' && n.left.name === name)

// The client factory call behind a client variable: its declaration, else its assignment in the it block or a before hook.
const clientOf = (ctx, scope, name) => {
  const origin = originOf(scope, { type: 'Identifier', name })
  const own = origin.node ? factoryCall(origin.scope, origin.node) : null
  if (own) return { call: own, scope: origin.scope }
  const sites = [{ body: ctx.it.body, scope: ctx.scope }, ...ctx.hooks]
  const found = sites.flatMap((s) => assigned(s.body, name).map((a) => ({ call: factoryCall(s.scope, a.right), scope: s.scope }))).find((c) => c.call)
  return found ?? null
}

/** The local copy helper a call runs: { fn, scope, copyCall } when its body has exactly one `<client>.copyObject(...)`. */
export const copyHelperOf = (scope, call) => {
  const local = call?.type === 'CallExpression' && call.callee.type === 'Identifier' ? localFunction(scope, call.callee.name) : null
  const copies = local ? collect(local.fn.body, (n) => n.type === 'CallExpression' && propName(n.callee) === 'copyObject' && n.callee.object.type === 'Identifier') : []
  return copies.length === 1 && !call.arguments.some((a) => a.type === 'SpreadElement') ? { ...local, copyCall: copies[0] } : null
}

const sourceNameOf = (program, scope, idNode) => {
  if (idNode?.type !== 'MemberExpression' || propName(idNode) !== 'id') return {}
  const name = memberValue(program, scope, evaluate(program, scope, idNode.object), 'name')
  return name.kind === 'lit' && typeof name.value === 'string' ? { sourceName: name.value } : {}
}

/** { step, client } for one `<as> = await copyOf(…)` call evaluated in callerScope, or null. */
export const copyStepOf = (ctx, { call, scope: callerScope, as }) => {
  const helper = copyHelperOf(callerScope, call)
  if (!helper) return null
  const { program } = ctx
  const inner = { ...helper.scope, frames: [localsFrame(helper.fn.body), paramsFrame(helper.fn, call.arguments, callerScope, helper.scope), ...helper.scope.frames] }
  const arg = helper.copyCall.arguments[0]
  const client = clientOf(ctx, inner, helper.copyCall.callee.object.name)
  const clientArg = client?.call.arguments[0]
  const sourceId = lit(program, inner, property(arg, 'id'), isGuid)
  const numericType = lit(program, inner, property(arg, 'numericType'), isType)
  const folderId = lit(program, inner, property(arg, 'folderId'), isGuid)
  const projectId = property(arg, 'projectId') ? lit(program, inner, property(arg, 'projectId'), isGuid) : lit(program, client?.scope ?? inner, property(clientArg, 'projectId'), isGuid)
  const name = nameOf(program, inner, property(arg, 'name'))
  if (!client || !property(clientArg, 'credentials') || [sourceId, numericType, folderId, projectId, name].includes(null)) return null
  const args = { as, sourceId, ...sourceNameOf(program, inner, property(arg, 'id')), numericType, projectId, folderId, name }
  return { step: { recipe: 'object.copy', args, source: ctx.source(call.loc.start.line) }, client: { node: property(clientArg, 'credentials'), scope: client.scope, name: helper.copyCall.callee.object.name } }
}
