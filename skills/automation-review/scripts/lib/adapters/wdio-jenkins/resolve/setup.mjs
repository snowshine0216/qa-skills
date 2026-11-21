// Setup and cleanup steps of a TC (SPEC-hand-check F1 shape (b)), pure. When a custom app is opened
// with an id the script got from a REST helper it ran first (`id = await createCustomApp({
// credentials, customAppInfo })`, or `createCustomAppAndOpenIt(credentials, customAppInfo)`), and
// that body resolves to a `getCustomAppBody({...})` call, the TC gets a setup step
//   { recipe: 'custom-app.create', args: { body }, source: 'spec:<path>@<sha8>:L<n>' }
// body = { call: 'getCustomAppBody', module, args } (literal arguments), or
//        { export, module } (a constants export holding a getCustomAppBody call with runtime
//        arguments, evaluated by hand-setup from the saved module at the failing commit),
//        plus `assignments: [{ path, value, source }]` when the spec sets literal values on the body
//        variable before the create call (decision 2, bodyAssignments.mjs; hand-setup applies them),
// and a `custom-app.delete` cleanup step when the spec deletes that id. No match → no steps (a
// tool gap: the hand check reports it, it never guesses).
// F1d: the steps come with setupAccount { user, password }, the create call's own `credentials`
// argument resolved like the login's (unresolved → hand-setup falls back to the case account).
import { resolveCredentials } from './account.mjs'
import { collect, propName } from './ast.mjs'
import { bodyAssignments } from './bodyAssignments.mjs'
import { moduleAt, moduleScope } from './context.mjs'
import { jsonOf } from './literal.mjs'

export const SETUP_RECIPES = Object.freeze(['custom-app.create', 'custom-app.delete'])
export const CUSTOM_APP_BODY_MODULE = 'constants/customApp/customAppBody.js'
const BODY_FN = 'getCustomAppBody'
const CREATE_CALLS = Object.freeze({
  createCustomApp: { body: { key: 'customAppInfo' }, credentials: { key: 'credentials' } },
  createCustomAppAndOpenIt: { body: { index: 1 }, credentials: { index: 0 } },
})
const DELETE_CALLS = new Set(['deleteCustomAppList', 'deleteCustomApp'])

const unwrap = (n) => (n?.type === 'AwaitExpression' ? unwrap(n.argument) : n)
const calleeName = (call) => (call?.callee?.type === 'Identifier' ? call.callee.name : propName(call?.callee))
const property = (obj, key) => (obj?.type === 'ObjectExpression' ? obj.properties.find((p) => p.type === 'Property' && !p.computed && (p.key.name ?? p.key.value) === key)?.value : null)

const idNameOf = (open) => {
  const { keyed, index } = open.shape.idParam
  const arg = keyed ? property(open.call.arguments[0], keyed) : open.call.arguments[index]
  return arg?.type === 'Identifier' ? arg.name : null
}

// `name = await createCustomApp(…)` or `const name = await createCustomApp(…)` → the create call.
const createOf = (name) => (n) => {
  const [target, value] = n.type === 'AssignmentExpression' && n.operator === '=' ? [n.left, n.right] : n.type === 'VariableDeclarator' ? [n.id, n.init] : [null, null]
  const call = target?.type === 'Identifier' && target.name === name ? unwrap(value) : null
  return call?.type === 'CallExpression' && Object.hasOwn(CREATE_CALLS, calleeName(call)) ? call : null
}

const creates = (body, name) => collect(body, (n) => createOf(name)(n) !== null).map(createOf(name))

// The it block's last create before the open call, else the last one in its before hooks.
const findCreate = (ctx, name, openLine) => {
  const own = creates(ctx.it.body, name).filter((c) => c.loc.start.line < openLine).at(-1)
  if (own) return { call: own, scope: ctx.scope }
  return ctx.hooks.flatMap((h) => creates(h.body, name).map((call) => ({ call, scope: h.scope }))).at(-1) ?? null
}

const argOf = (call, part) => {
  const how = CREATE_CALLS[calleeName(call)][part]
  return how.key ? property(call.arguments[0], how.key) : call.arguments[how.index]
}

const importOf = (scope, node) => (node?.type === 'Identifier' ? scope.imports[node.name] ?? null : null)
const savedPath = (program, path) => moduleAt(program, path)?.path ?? path

// The module defining the called getCustomAppBody: a named import, or a namespace import's member.
const fnModule = (program, scope, callee) => {
  const imp = callee.type === 'Identifier' ? importOf(scope, callee) : importOf(scope, callee.object)
  return imp ? savedPath(program, imp.module) : null
}

const callBody = (program, scope, call) => {
  const module = fnModule(program, scope, call.callee)
  if (!module?.endsWith(`/${CUSTOM_APP_BODY_MODULE}`)) return null
  const args = call.arguments.length === 1 ? jsonOf(program, scope, call.arguments[0]) : { ok: false }
  return args.ok ? { call: BODY_FN, module, args: args.value } : { runtime: true }
}

const isConstants = (program, path) => path.startsWith(`${program.specRoot}/constants/`)

const exportInit = (mod, name) => mod.ast.body
  .filter((s) => s.type === 'ExportNamedDeclaration' && s.declaration?.type === 'VariableDeclaration')
  .flatMap((s) => s.declaration.declarations)
  .find((d) => d.id.type === 'Identifier' && d.id.name === name)?.init ?? null

const exportBody = (program, modulePath, name) => {
  const mod = moduleAt(program, modulePath)
  const init = mod?.ast ? exportInit(mod, name) : null
  if (calleeName(init) !== BODY_FN) return null
  const body = callBody(program, moduleScope(program, mod), init)
  if (body?.runtime) return isConstants(program, mod.path) ? { export: name, module: mod.path } : null
  return body
}

const ALLOWED_CALLS = new Set([...Object.keys(CREATE_CALLS), ...DELETE_CALLS])

// A body variable: its initializer's body, with the plain literal assignments the spec makes to it
// before the create call (decision 2, bodyAssignments.mjs); any other change refuses (null).
const variableBody = (program, scope, name, createLine) => {
  const init = scope.frames.find((f) => f.decls.has(name))?.decls.get(name).node
  if (!init) return null
  const changes = bodyAssignments({ program, scope, name, init, createLine, allowedCalls: ALLOWED_CALLS })
  if (changes.refused) return null
  const base = bodyOf(program, scope, init, createLine)
  return base && !base.runtime && changes.assignments.length > 0 ? { ...base, assignments: changes.assignments } : base
}

const importedBody = (program, scope, name, createLine) => {
  const imp = scope.imports[name]
  if (!imp || imp.imported === '*' || imp.imported === 'default') return null
  const changes = bodyAssignments({ program, scope, name, init: null, createLine, allowedCalls: ALLOWED_CALLS })
  return changes.refused || changes.assignments.length > 0 ? null : exportBody(program, imp.module, imp.imported)
}

const bodyOf = (program, scope, node, createLine) => {
  const n = unwrap(node)
  if (n?.type === 'CallExpression') return calleeName(n) === BODY_FN ? callBody(program, scope, n) : null
  if (n?.type === 'MemberExpression' && !n.computed) {
    const imp = importOf(scope, n.object)
    return imp?.imported === '*' ? exportBody(program, imp.module, n.property.name) : null
  }
  if (n?.type !== 'Identifier') return null
  if (scope.frames.some((f) => f.decls.has(n.name))) return variableBody(program, scope, n.name, createLine)
  return importedBody(program, scope, n.name, createLine)
}

const mentions = (node, name) => collect(node, (n) => n.type === 'Identifier' && n.name === name).length > 0

const cleanupOf = (ctx, name) => {
  const del = collect(ctx.module.ast, (n) => n.type === 'CallExpression' && DELETE_CALLS.has(calleeName(n)) && n.arguments.some((a) => mentions(a, name)))[0]
  return del ? { cleanup: [{ recipe: 'custom-app.delete', args: {}, source: ctx.source(del.loc.start.line) }] } : {}
}

const setupAccountOf = (ctx, create, ciUser) =>
  resolveCredentials({ program: ctx.program, scope: create.scope, node: argOf(create.call, 'credentials'), ciUser, role: 'setup call credentials' })

/** { setup, setupAccount, cleanup? } for a custom-app open whose id the script creates over REST, else {}. */
export const resolveSetup = (ctx, open, { ciUser } = {}) => {
  if (ctx.reason || open?.shape?.kind !== 'config' || !open.call) return {}
  const name = idNameOf(open)
  const create = name ? findCreate(ctx, name, open.line) : null
  const body = create ? bodyOf(ctx.program, create.scope, argOf(create.call, 'body'), create.call.loc.start.line) : null
  if (!body || body.runtime) return {}
  const setup = [{ recipe: 'custom-app.create', args: { body }, source: ctx.source(create.call.loc.start.line) }]
  return { setup, setupAccount: setupAccountOf(ctx, create, ciUser), ...cleanupOf(ctx, name) }
}
