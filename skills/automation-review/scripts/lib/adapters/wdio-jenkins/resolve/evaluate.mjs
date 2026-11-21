// Static evaluation of constant expressions over the saved sources: literals, object
// literals, identifiers (locals, imports), member chains, spreads. Anything else is
// `unknown` with the reason. Never executes code. Pure.
//   lit     { kind, value, line, module, chain|null, key|null, holder: obj|null }
//   obj     { kind, node, scope, module, chain|null }
//   ns      { kind, module }   (import * as x)
//   fn      { kind, node, scope }   (a function value; called by callValue.mjs: F1h)
//   ci      { kind, field }   (`browsers.params.credentials[.username|.password]`, the CI login: F1h)
//   base    { kind, parsed? }   (`browser.options.baseUrl`, the case's base URL: F1h)
//   envTemplate { kind, pieces, line, module }   (a string joining the CI user or the base URL; pieces.mjs)
//   unknown { kind, reason }
import { posix } from 'node:path'
import { compact, keyName, propName, sourceText, stringValue } from './ast.mjs'
import { callValue } from './callValue.mjs'
import { choiceValue, plusValue, templateValue } from './operators.mjs'
import { moduleAt, moduleScope } from './context.mjs'

const MAX_DEPTH = 24
const CI_CHAIN = ['browsers', 'params', 'credentials']
const CI_FIELDS = new Set(['username', 'password'])
const FUNCTIONS = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration'])
const unknown = (reason) => ({ kind: 'unknown', reason })

export const exprText = (program, scope, node) => {
  const mod = program.modules.get(scope.module)
  return mod ? compact(sourceText(mod.text, node)).slice(0, 160) : node.type
}

const runtime = (program, scope, node) => unknown(`${exprText(program, scope, node)} is computed at runtime`)

const chainOf = (node) => {
  if (node.type === 'Identifier') return [node.name]
  const prop = node.type === 'MemberExpression' ? propName(node) : null
  return prop === null ? null : [...(chainOf(node.object) ?? [null]), prop]
}

// `browsers.params.credentials` (and its username / password): the CI login, not a constant.
const ciField = (node) => {
  const chain = chainOf(node)
  if (!chain || chain.length < 3 || chain.slice(0, 3).some((c, i) => c !== CI_CHAIN[i])) return null
  if (chain.length === 3) return 'credentials'
  return chain.length === 4 && CI_FIELDS.has(chain[3]) ? chain[3] : null
}

// `browser.options.baseUrl`: the run's base URL (the case's baseUrl), not a constant.
const isBaseUrl = (node) => String(chainOf(node)) === 'browser,options,baseUrl'

const literal = (node, scope, meta) => ({ kind: 'lit', value: node.type === 'Literal' ? node.value : stringValue(node), line: node.loc.start.line, module: scope.module, chain: meta.chain ?? null, key: meta.key ?? null, holder: meta.holder ?? null })

const declares = (decl, name) => decl?.declarations?.some((d) => d.id.name === name) || (decl?.type === 'FunctionDeclaration' && decl.id?.name === name)

// `export default function f() {}`, `export default <expr>`: the default export's value.
const defaultExportOf = (program, modulePath, name, depth) => {
  const mod = moduleAt(program, modulePath)
  if (!mod) return unknown(`${name} from ${modulePath}: module not read`)
  if (mod.error) return unknown(`${modulePath} does not parse`)
  const decl = mod.ast.body.find((s) => s.type === 'ExportDefaultDeclaration')?.declaration
  if (!decl) return unknown(`${mod.path} has no default export`)
  return evaluate(program, moduleScope(program, mod), decl, {}, depth + 1)
}

const exportedLocal = (mod, name) => {
  const direct = mod.ast.body.some((s) => s.type === 'ExportNamedDeclaration' && declares(s.declaration, name))
  if (direct) return name
  const spec = mod.ast.body.flatMap((s) => (s.type === 'ExportNamedDeclaration' && !s.source ? s.specifiers : [])).find((s) => s.exported.name === name)
  return spec ? spec.local.name : null
}

/** An export of a module by name. */
export const exportOf = (program, modulePath, name, depth = 0) => {
  const mod = moduleAt(program, modulePath)
  if (!mod) return unknown(`${name} from ${modulePath}: module not read`)
  if (mod.error) return unknown(`${modulePath} does not parse`)
  const local = exportedLocal(mod, name)
  if (!local) return unknown(`${name} is not exported by ${mod.path}`)
  const scope = moduleScope(program, mod)
  return bindingValue(program, scope, scope.frames[0].decls.get(local), { chain: [name] }, depth + 1)
}

const importValue = (program, imp, name, depth) => {
  if (imp.imported === '*') return moduleAt(program, imp.module) ? { kind: 'ns', module: moduleAt(program, imp.module).path } : unknown(`${name}: module ${imp.module} not read`)
  if (imp.imported === 'default') return defaultExportOf(program, imp.module, name, depth)
  return exportOf(program, imp.module, imp.imported, depth)
}

// `undefined`: a missing argument (callValue.mjs) or the global itself.
const undefinedValue = (scope) => ({ kind: 'lit', value: undefined, line: 0, module: scope.module, chain: null, key: null, holder: null })

const bindingValue = (program, scope, binding, meta, depth) => {
  if (!binding) return unknown('not declared')
  if (binding.undef) return undefinedValue(scope)
  if (binding.member) return memberValue(program, scope, evaluate(program, scope, binding.member.object, {}, depth + 1), binding.member.prop, depth)
  return binding.node ? evaluate(program, binding.scope ?? scope, binding.node, meta, depth + 1) : unknown('declared without a value')
}

const identifierValue = (program, scope, name, depth) => {
  const index = scope.frames.findIndex((f) => f.decls.has(name))
  if (index >= 0) {
    const frame = scope.frames[index]
    return bindingValue(program, scope, frame.decls.get(name), { chain: frame.top ? [name] : null }, depth)
  }
  if (scope.imports[name]) return importValue(program, scope.imports[name], name, depth)
  return name === 'undefined' ? undefinedValue(scope) : unknown(`${name} is a runtime value`)
}

/** A property of an evaluated object (last definition wins; spreads followed). */
export const memberValue = (program, scope, base, prop, depth = 0) => {
  if (base.kind === 'unknown') return base
  if (base.kind === 'ns') return exportOf(program, base.module, prop, depth)
  if (base.kind === 'ci') return base.field === 'credentials' && CI_FIELDS.has(prop) ? { kind: 'ci', field: prop } : unknown(`${prop} of the CI ${base.field}`)
  if (base.kind !== 'obj') return unknown(`${prop} of a ${typeof base.value} value`)
  const entries = [...base.node.properties].reverse()
  for (const p of entries) {
    if (p.type === 'SpreadElement') {
      const spread = evaluate(program, base.scope, p.argument, {}, depth + 1)
      if (spread.kind === 'unknown') return spread
      const inner = memberValue(program, base.scope, spread, prop, depth + 1)
      if (!(inner.kind === 'unknown' && inner.missing)) return inner
    } else if (keyName(p) === prop) {
      return evaluate(program, base.scope, p.value, { chain: base.chain ? [...base.chain, prop] : null, key: prop, holder: base }, depth + 1)
    }
  }
  return { ...unknown(`${prop} is not a property of the object at ${base.module}:L${base.node.loc.start.line}`), missing: true }
}

/** Evaluate a node in a scope. `meta` carries the constant chain, key and holder for literals. */
export const evaluate = (program, scope, node, meta = {}, depth = 0) => {
  if (depth > MAX_DEPTH) return unknown('reference chain too deep')
  if (!node) return unknown('no value')
  switch (node.type) {
    case 'Literal':
      return literal(node, scope, meta)
    case 'TemplateLiteral':
      return node.expressions.length === 0 ? literal(node, scope, meta) : templateValue({ ...call(program, scope, node, depth), meta })
    case 'CallExpression':
      return callValue(call(program, scope, node, depth))
    case 'ConditionalExpression':
    case 'LogicalExpression':
      return choiceValue({ ...call(program, scope, node, depth), meta })
    case 'BinaryExpression':
      return plusValue({ ...call(program, scope, node, depth), meta })
    case 'AwaitExpression':
      return evaluate(program, scope, node.argument, meta, depth + 1)
    case 'ObjectExpression':
      return { kind: 'obj', node, scope, module: scope.module, chain: meta.chain ?? null }
    case 'Identifier':
      return identifierValue(program, scope, node.name, depth)
    case 'ChainExpression':
      return evaluate(program, scope, node.expression, meta, depth + 1)
    case 'MemberExpression': {
      const ci = ciField(node)
      if (ci) return { kind: 'ci', field: ci }
      if (isBaseUrl(node)) return { kind: 'base' }
      const prop = propName(node)
      if (prop === null) return runtime(program, scope, node)
      return memberValue(program, scope, evaluate(program, scope, node.object, {}, depth + 1), prop, depth)
    }
    default:
      return FUNCTIONS.has(node.type) ? { kind: 'fn', node, scope } : runtime(program, scope, node)
  }
}

// The arguments the callValue.mjs / operators.mjs helpers take (evaluate passed in, the runtime fallback precomputed).
const call = (program, scope, node, depth) => ({ program, scope, node, depth, evaluate, runtime: runtime(program, scope, node) })

const IDENT = /^[\w$-]+$/
const isConstantsModule = (path) => path.split('/').includes('constants')

/** Field source of a literal: `constant:<module>.<chain>` for a constants module export, else `spec:<path>@<sha8>:L<n>`. */
export const sourceOf = (program, lit) => {
  const usable = lit.chain && lit.chain.every((c) => IDENT.test(c)) && isConstantsModule(lit.module)
  if (usable) return `constant:${posix.basename(lit.module).replace(/\.[cm]?[jt]s$/, '')}.${lit.chain.join('.')}`
  return `spec:${lit.module}@${program.sha8}:L${lit.line}`
}
