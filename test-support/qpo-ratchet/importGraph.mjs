// Import-graph extraction for the qa-plan-orchestrator dependency ratchet
// (WS0-2). extractSpecifiers/resolveSpecifier are pure — no I/O. buildImportGraph
// is the filesystem boundary: it reads each file, parses, resolves, and never
// swallows a parse failure (ModuleParseError propagates so an unparseable
// file can never read as an empty, edge-free module).
//
// The generic AST walk below (collectTargetNodes/visitValue) deliberately
// mirrors measure.mjs's visitNode/visitValue: visit every own property whose
// value is an object with a string `type`, and every array element likewise.
// That is what lets a dynamic `import()` be found no matter how deeply it is
// nested (function body, callback, conditional) without a hand-written
// per-node-type visitor table. measure.mjs is already reviewed and committed
// from a prior task, so this is a small, deliberate local duplication rather
// than a shared extraction — noted for the maintainer to decide on later.

import { readFile } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { parseModuleSource } from './parse.mjs'
import { isProductionModule } from './scope.mjs'
import { QPO_SCOPE } from './scopes.mjs'

const STATIC_TYPE = 'ImportDeclaration'
const REEXPORT_TYPES = new Set(['ExportNamedDeclaration', 'ExportAllDeclaration'])
const DYNAMIC_TYPE = 'ImportExpression'
const TARGET_TYPES = new Set([STATIC_TYPE, 'ExportNamedDeclaration', 'ExportAllDeclaration', DYNAMIC_TYPE])
const RELATIVE_SPECIFIER = /^\.\.?\//
const QUERY_OR_HASH_SUFFIX = /[?#].*$/

/**
 * Pure. Returns every import specifier `source` (the contents of `filePath`)
 * references, classified into static/reexport/dynamic literal specifiers, plus
 * unresolvableDynamic locations for dynamic imports whose specifier is not a
 * literal string. Propagates ModuleParseError on a syntax error.
 */
export function extractSpecifiers(source, filePath) {
  const ast = parseModuleSource(source, filePath)
  const nodes = collectTargetNodes(ast).sort((a, b) => a.start - b.start)

  const staticSpecs = nodes.filter((n) => n.type === STATIC_TYPE).map((n) => n.source.value)
  const reexportSpecs = nodes
    .filter((n) => REEXPORT_TYPES.has(n.type) && n.source !== null)
    .map((n) => n.source.value)

  const dynamicNodes = nodes.filter((n) => n.type === DYNAMIC_TYPE)
  const dynamicSpecs = dynamicNodes.filter((n) => isLiteralString(n.source)).map((n) => n.source.value)
  const unresolvableDynamic = dynamicNodes
    .filter((n) => !isLiteralString(n.source))
    .map((n) => ({ line: n.loc.start.line }))

  return { static: staticSpecs, reexport: reexportSpecs, dynamic: dynamicSpecs, unresolvableDynamic }
}

/**
 * Pure. Resolves `specifier` (as written in `fromRelPath`) to a repo-relative
 * POSIX path regardless of production scope, or null if it is external (bare
 * package, node: builtin). Node ESM allows a trailing `?query` or `#hash` on a
 * relative specifier (e.g. `./a.mjs?v=1`); that suffix is stripped here so a
 * caller checking the result against a literal `.mjs`-suffixed scope rule
 * never sees an otherwise-real path spoiled by it. Exported separately from
 * resolveSpecifier for callers (facadeImportAnalysis.mjs) that need to name a
 * real out-of-scope path — e.g. a shared repo-root `lib/` leaf — rather than
 * treating "outside this ratchet's production root" as unresolvable.
 */
export function resolveRelativeSpecifierPath(fromRelPath, specifier) {
  if (!RELATIVE_SPECIFIER.test(specifier)) return null
  return posix.join(posix.dirname(fromRelPath), specifier).replace(QUERY_OR_HASH_SUFFIX, '')
}

/**
 * Pure. Resolves `specifier` (as written in `fromRelPath`) to a repo-relative
 * POSIX path, or null if it is external (bare package, node: builtin) or
 * resolves outside production scope.
 */
export function resolveSpecifier(fromRelPath, specifier, scope = QPO_SCOPE) {
  const resolved = resolveRelativeSpecifierPath(fromRelPath, specifier)
  return resolved !== null && isProductionModule(resolved, scope) ? resolved : null
}

/**
 * Filesystem boundary. Reads each of `files` under `repoRoot`, extracts and
 * resolves its specifiers, and assembles the whole-repo import graph.
 * Propagates ModuleParseError — a file that will not parse fails the whole
 * run; never a partial graph.
 */
export async function buildImportGraph(repoRoot, files, scope = QPO_SCOPE) {
  const sortedFiles = [...files].sort()
  const perFile = await Promise.all(sortedFiles.map((relPath) => readAndExtract(repoRoot, relPath)))

  const edges = dedupeEdges(perFile.flatMap(({ relPath, specifiers }) => edgesForFile(relPath, specifiers, scope)))
  const unresolvableDynamic = perFile
    .flatMap(({ relPath, specifiers }) => specifiers.unresolvableDynamic.map((u) => ({ file: relPath, line: u.line })))
    .sort(compareUnresolvable)

  return { nodes: sortedFiles, edges, unresolvableDynamic }
}

async function readAndExtract(repoRoot, relPath) {
  const source = await readFile(join(repoRoot, relPath), 'utf8')
  return { relPath, specifiers: extractSpecifiers(source, relPath) }
}

function edgesForFile(fromRelPath, specifiers, scope) {
  return [
    ...edgesForKind(fromRelPath, specifiers.static, 'static', scope),
    ...edgesForKind(fromRelPath, specifiers.reexport, 'reexport', scope),
    ...edgesForKind(fromRelPath, specifiers.dynamic, 'dynamic', scope),
  ]
}

function edgesForKind(fromRelPath, specifierList, kind, scope) {
  return specifierList
    .map((specifier) => resolveSpecifier(fromRelPath, specifier, scope))
    .filter((resolved) => resolved !== null)
    .map((to) => ({ from: fromRelPath, to, kind }))
}

// Two import statements to the same target of the same kind are the same
// graph edge — the Map constructor collapses duplicate keys, keeping the
// first-seen position, so this needs no explicit mutation of a shared set.
function dedupeEdges(edges) {
  const uniqueByKey = new Map(edges.map((e) => [`${e.from} ${e.to} ${e.kind}`, e]))
  return [...uniqueByKey.values()]
}

function compareUnresolvable(a, b) {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1
  return a.line - b.line
}

const isLiteralString = (node) => node.type === 'Literal' && typeof node.value === 'string'

function collectTargetNodes(root) {
  return visitValue(root)
}

function visitValue(value) {
  if (Array.isArray(value)) return value.flatMap(visitValue)
  if (!isAstNode(value)) return []
  const own = TARGET_TYPES.has(value.type) ? [value] : []
  const children = Object.entries(value)
    .filter(([key]) => key !== 'loc')
    .flatMap(([, v]) => visitValue(v))
  return [...own, ...children]
}

const isAstNode = (value) => value !== null && typeof value === 'object' && typeof value.type === 'string'
