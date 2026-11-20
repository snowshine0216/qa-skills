// Setup and cleanup steps of a TC (SPEC-hand-check F1 shape (b)), pure. When a custom app is opened
// with an id the script got from a REST helper it ran first (`id = await createCustomApp({
// credentials, customAppInfo })`, or `createCustomAppAndOpenIt(credentials, customAppInfo)`), and
// that body resolves to a `getCustomAppBody({...})` call, the TC gets a setup step
//   { recipe: 'custom-app.create', args: { body }, source: 'spec:<path>@<sha8>:L<n>' }
// body = { call: 'getCustomAppBody', module, args } (literal arguments), or
//        { export, module } (a constants export holding a getCustomAppBody call with runtime
//        arguments, evaluated by hand-setup from the saved module at the failing commit),
// and a `custom-app.delete` cleanup step when the spec deletes that id. No match → no steps (a
// tool gap: the hand check reports it, it never guesses).
// F1d: the steps come with setupAccount { user, password }, the create call's own `credentials`
// argument resolved like the login's (unresolved → hand-setup falls back to the case account).
import { resolveCredentials } from './account.mjs'
import { collect, propName } from './ast.mjs'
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

// A body variable changed after its declaration (`body.x = …`) is not what its initializer says.
const rootName = (n) => (n?.type === 'MemberExpression' ? rootName(n.object) : n?.type === 'Identifier' ? n.name : null)
const mutated = (program, scope, name) => {
  const ast = program.modules.get(scope.module)?.ast
  return Boolean(ast) && collect(ast, (n) => n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && rootName(n.left) === name).length > 0
}

const bodyOf = (program, scope, node) => {
  const n = unwrap(node)
  if (n?.type === 'CallExpression') return calleeName(n) === BODY_FN ? callBody(program, scope, n) : null
  if (n?.type === 'MemberExpression' && !n.computed) {
    const imp = importOf(scope, n.object)
    return imp?.imported === '*' ? exportBody(program, imp.module, n.property.name) : null
  }
  if (n?.type !== 'Identifier' || mutated(program, scope, n.name)) return null
  const frame = scope.frames.find((f) => f.decls.has(n.name))
  if (frame) return frame.decls.get(n.name).node ? bodyOf(program, scope, frame.decls.get(n.name).node) : null
  const imp = scope.imports[n.name]
  return imp && imp.imported !== '*' && imp.imported !== 'default' ? exportBody(program, imp.module, imp.imported) : null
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
  const body = create ? bodyOf(ctx.program, create.scope, argOf(create.call, 'body')) : null
  if (!body || body.runtime) return {}
  const setup = [{ recipe: 'custom-app.create', args: { body }, source: ctx.source(create.call.loc.start.line) }]
  return { setup, setupAccount: setupAccountOf(ctx, create, ciUser), ...cleanupOf(ctx, name) }
}
