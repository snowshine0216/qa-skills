// Spec-source parsing and relative imports (SPEC-wdio-jenkins-adapter L0.4 / resolve). Pure.
// Sources are parsed, never executed.
import { parse } from 'acorn'
import { posix } from 'node:path'

const PARSE_OPTIONS = Object.freeze({ ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true })
const IMPORT_RE = /^\s*(?:import|export)\b[^'"]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm

/** @returns {{ ast } | { error: string }} */
export const parseSource = (text) => {
  try {
    return { ast: parse(String(text), PARSE_OPTIONS) }
  } catch (error) {
    return { error: String(error.message).slice(0, 200) }
  }
}

/** A relative specifier from a repo path → normalized repo path, or null (bare package, or escapes the repo). */
export const resolveRelative = (fromPath, specifier) => {
  if (typeof specifier !== 'string' || !specifier.startsWith('.')) return null
  const joined = posix.normalize(posix.join(posix.dirname(fromPath), specifier))
  return joined.startsWith('../') || joined === '..' || joined.startsWith('/') ? null : joined
}

export const candidatePaths = (path) =>
  /\.[cm]?[jt]s$/.test(path) ? [path] : [path, `${path}.js`, `${path}.ts`, `${path}/index.js`]

export const isUnderRoot = (path, specRoot) =>
  typeof path === 'string' && path.startsWith(`${specRoot}/`) && !path.split('/').includes('node_modules') && !path.split('/').includes('..')

const SOURCE_NODES = new Set(['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'])

const specifiersOf = (text) => {
  const parsed = parseSource(text)
  if (parsed.ast) return parsed.ast.body.filter((n) => SOURCE_NODES.has(n.type) && n.source).map((n) => n.source.value)
  return [...String(text).matchAll(IMPORT_RE)].map((m) => m[1] ?? m[2])
}

/** Relative imports of a module as repo paths, in source order, unique. */
export const relativeImports = (text, fromPath) => {
  const paths = specifiersOf(text).map((s) => resolveRelative(fromPath, s)).filter(Boolean)
  return paths.filter((p, i) => paths.indexOf(p) === i)
}

const bindingOf = (module) => (spec) => {
  if (spec.type === 'ImportNamespaceSpecifier') return [spec.local.name, { module, imported: '*' }]
  if (spec.type === 'ImportDefaultSpecifier') return [spec.local.name, { module, imported: 'default' }]
  return [spec.local.name, { module, imported: spec.imported.name ?? spec.imported.value }]
}

/** Local import names → { module (repo path, unresolved extension kept), imported: name | '*' | 'default' }. */
export const importBindings = (ast, fromPath) =>
  Object.fromEntries(
    ast.body
      .filter((n) => n.type === 'ImportDeclaration')
      .flatMap((n) => {
        const module = resolveRelative(fromPath, n.source.value)
        return module ? n.specifiers.map(bindingOf(module)) : []
      }),
  )
