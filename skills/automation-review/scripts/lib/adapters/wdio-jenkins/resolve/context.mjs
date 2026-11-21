// The program (saved spec-source files, parsed once) and one TC's context in it:
// its it block (with the body of a function it delegates to inlined: delegate.mjs, F1h), the
// scopes around it, and its before hooks. Pure.
import { FUNCTION_TYPES, collect, keyName, titleText, walk } from './ast.mjs'
import { inlineDelegates } from './delegate.mjs'
import { localFunction, paramsFrame, unknownParamsFrame } from './params.mjs'
import { candidatePaths, importBindings, parseSource } from './imports.mjs'

const IT_NAMES = new Set(['it', 'fit', 'xit', 'test'])
const HOOK_NAMES = new Set(['beforeEach', 'beforeAll', 'before'])

const isMethod = (n) => n.type === 'MethodDefinition' || (n.type === 'Property' && FUNCTION_TYPES.has(n.value?.type))

// Page-object methods by name → [{ path, fn }], built once per program.
const methodIndex = (modules) => {
  const entries = modules
    .filter((m) => m.ast && m.path.includes('/pageObjects/'))
    .flatMap((m) => collect(m.ast, isMethod).map((n) => [keyName(n), { path: m.path, fn: n.value }]))
  return entries.reduce((map, [name, entry]) => map.set(name, [...(map.get(name) ?? []), entry]), new Map())
}

/** files = { [repoPath]: text } → program; each module parsed once ({ text, ast } or { text, error }). */
export const buildProgram = ({ files, sha8, specRoot }) => {
  const modules = Object.entries(files).map(([path, text]) => ({ path, text, ...parseSource(text) }))
  return { sha8, specRoot, modules: new Map(modules.map((m) => [m.path, m])), methods: methodIndex(modules) }
}

/** The module at a path, trying the extension candidates of an extensionless import. */
export const moduleAt = (program, path) =>
  candidatePaths(path).map((p) => program.modules.get(p)).find(Boolean) ?? null

const declTargets = (decl) => {
  if (decl.id.type === 'Identifier') return [[decl.id.name, { node: decl.init }]]
  if (decl.id.type !== 'ObjectPattern' || !decl.init) return []
  return decl.id.properties
    .filter((p) => p.type === 'Property' && !p.computed && p.key.type === 'Identifier' && p.value.type === 'Identifier')
    .map((p) => [p.value.name, { member: { object: decl.init, prop: p.key.name } }])
}

const statementTargets = (s) => {
  if (s.type === 'VariableDeclaration') return s.declarations.flatMap(declTargets)
  return s.type === 'FunctionDeclaration' && s.id ? [[s.id.name, { node: s }]] : []
}

const declarationsOf = (statements) =>
  statements
    .map((s) => (s.type === 'ExportNamedDeclaration' && s.declaration ? s.declaration : s))
    .flatMap(statementTargets)

// First declaration of a name wins (reverse so Map keeps the first).
const frameOf = (pairs, top = false) => ({ decls: new Map([...pairs].reverse()), top })

const deepDeclarations = (body) =>
  collect(body, (n) => n.type === 'VariableDeclarator', { skipFunctions: true }).flatMap(declTargets)

/** A frame of the declarations anywhere in a function body (not inside nested functions). */
export const localsFrame = (body) => frameOf(deepDeclarations(body))

const bodyStatements = (fn) => (fn.body?.type === 'BlockStatement' ? fn.body.body : [])

/** A scope: frames innermost first, then the module's imports. */
export const moduleScope = (program, mod) => ({
  module: mod.path,
  frames: [frameOf(declarationsOf(mod.ast.body), true)],
  imports: importBindings(mod.ast, mod.path),
})

const scopeWith = (base, frames) => ({ ...base, frames: [...frames, ...base.frames] })

const isItFor = (tcId, text) => (n) =>
  n.type === 'CallExpression' &&
  (IT_NAMES.has(n.callee.name) || IT_NAMES.has(n.callee.object?.name)) &&
  (titleText(n.arguments[0], text) ?? '').includes(`[${tcId}]`)

const findIt = (mod, tcId) => {
  const found = []
  walk(mod.ast, (n, ancestors) => { if (found.length === 0 && isItFor(tcId, mod.text)(n)) found.push({ call: n, ancestors }) })
  if (found.length === 0) return null
  const { call, ancestors } = found[0]
  const fn = call.arguments.find((a) => FUNCTION_TYPES.has(a.type))
  return fn ? { call, fn, enclosing: ancestors.filter((a) => FUNCTION_TYPES.has(a.type)).reverse() } : null
}

const hooksOf = (enclosing, base) =>
  enclosing.flatMap((fn, i) =>
    bodyStatements(fn)
      .filter((s) => s.type === 'ExpressionStatement' && s.expression.type === 'CallExpression' && HOOK_NAMES.has(s.expression.callee.name))
      .map((s) => s.expression.arguments.find((a) => FUNCTION_TYPES.has(a.type)))
      .filter(Boolean)
      .map((hook) => ({ body: hook.body, scope: scopeWith(base, [frameOf(deepDeclarations(hook.body)), ...enclosing.slice(i).map((f) => frameOf(declarationsOf(bodyStatements(f))))]) })))

// The frames an inlined function adds: its locals, then its parameters (bound to the call's arguments
// when the it block calls it, unknown when it is a callback handed to a wrapper).
const delegateFrames = (delegates, call, own) => delegates.flatMap((fn) => {
  const callee = localFunction(own, call.callee.name)
  const params = callee?.fn === fn ? paramsFrame(fn, call.arguments, own, callee.scope) : unknownParamsFrame(fn)
  return [localsFrame(fn.body), params]
})

const failure = (base, reason) => ({ ...base, it: null, reason })

/** One TC's context. `reason` is set (and `it` null) when the spec or its it block is missing. */
export const caseContext = (program, specPath, tcId) => {
  const base = { program, specPath, tcId, source: (line) => `spec:${specPath}@${program.sha8}:L${line}` }
  const mod = program.modules.get(specPath)
  if (!mod) return failure(base, `need spec source ${specPath} at ${program.sha8}`)
  if (mod.error) return failure(base, `need a parseable spec source ${specPath} (${mod.error})`)
  const found = findIt(mod, tcId)
  if (!found) return failure(base, `need the it block for [${tcId}] in ${specPath}`)
  const top = moduleScope(program, mod)
  const describeFrames = found.enclosing.map((f) => frameOf(declarationsOf(bodyStatements(f))))
  const own = scopeWith(top, [frameOf(deepDeclarations(found.fn.body)), ...describeFrames])
  const { body, delegates, call } = inlineDelegates(found.fn.body, own)
  return {
    ...base,
    reason: null,
    module: mod,
    it: { call: found.call, body, line: found.call.loc.start.line, endLine: found.call.loc.end.line },
    scope: scopeWith(own, delegateFrames(delegates, call, own)),
    hooks: hooksOf(found.enclosing, top),
  }
}
