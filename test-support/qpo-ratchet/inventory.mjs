// Machine-readable inventory record for the qa-plan-orchestrator size +
// dependency ratchet (WS0-3). buildModuleRecord is pure — it composes
// measure.mjs (lines + function spans), sideEffects.mjs (side-effect
// category), and export extraction over a single module's already-parsed
// AST, plus a lookup into an already-built import graph for that module's
// resolved internal imports. buildInventory is the filesystem boundary: it
// lists production modules, builds the whole-repo import graph once, reads
// each file, and assembles every module's record. Propagates ModuleParseError
// — never a partial inventory for an unparseable file.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseModuleSource } from './parse.mjs'
import { measureModule } from './measure.mjs'
import { classifySideEffects } from './sideEffects.mjs'
import { listProductionModules } from './scope.mjs'
import { buildImportGraph } from './importGraph.mjs'

const OVERSIZED_FUNCTION_LINES = 50

/**
 * Pure. Builds the inventory record for one module: `source` is the contents
 * of `filePath` (repo-relative POSIX path); `graph` is the whole-repo import
 * graph (as produced by importGraph.mjs's buildImportGraph) this module's
 * internalImports are looked up from. Propagates ModuleParseError.
 */
export function buildModuleRecord(source, filePath, graph) {
  const { lines, functions } = measureModule(source, filePath)
  const ast = parseModuleSource(source, filePath)
  return {
    path: filePath,
    lines,
    sideEffects: classifySideEffects(source, filePath),
    exports: extractExportNames(ast),
    internalImports: internalImportsFor(filePath, graph),
    oversizedFunctions: functions
      .filter((fn) => fn.lines > OVERSIZED_FUNCTION_LINES)
      .map(({ name, kind, startLine, endLine, lines: fnLines }) => ({ name, kind, startLine, endLine, lines: fnLines })),
  }
}

/**
 * Filesystem boundary. Lists every in-scope production module under
 * `repoRoot`, builds the whole-repo import graph once, reads each file, and
 * returns the complete inventory sorted by path. Propagates ModuleParseError.
 */
export async function buildInventory(repoRoot) {
  const files = await listProductionModules(repoRoot)
  const graph = await buildImportGraph(repoRoot, files)
  const sources = await Promise.all(files.map((relPath) => readFile(join(repoRoot, relPath), 'utf8')))
  const modules = files
    .map((relPath, i) => buildModuleRecord(sources[i], relPath, graph))
    .sort((a, b) => (a.path < b.path ? -1 : 1))

  return {
    generatedFrom: { fileCount: files.length },
    modules,
    totals: {
      files: files.length,
      modulesOver200: modules.filter((m) => m.lines > 200).length,
      functionsOver50: modules.reduce((sum, m) => sum + m.oversizedFunctions.length, 0),
    },
  }
}

function internalImportsFor(filePath, graph) {
  const targets = (graph.edges ?? []).filter((edge) => edge.from === filePath).map((edge) => edge.to)
  return [...new Set(targets)].sort()
}

function extractExportNames(ast) {
  const names = ast.body.flatMap(exportNamesForStatement)
  return [...new Set(names)].sort()
}

function exportNamesForStatement(statement) {
  if (statement.type === 'ExportDefaultDeclaration') return ['default']
  if (statement.type === 'ExportAllDeclaration') return [`*:${statement.source.value}`]
  if (statement.type === 'ExportNamedDeclaration') return exportNamesForNamed(statement)
  return []
}

function exportNamesForNamed(statement) {
  if (statement.declaration) return namesForDeclaration(statement.declaration)
  return statement.specifiers.map((spec) => exportedIdentifierName(spec.exported))
}

function namesForDeclaration(declaration) {
  if (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') {
    return declaration.id ? [declaration.id.name] : []
  }
  if (declaration.type === 'VariableDeclaration') {
    return declaration.declarations.flatMap((decl) => bindingNames(decl.id))
  }
  return []
}

// Handles plain identifiers plus basic destructuring patterns, so
// `export const { a, b } = obj` and `export const [a, b] = arr` are covered
// alongside the plain `export const x = 1` case.
function bindingNames(pattern) {
  if (pattern.type === 'Identifier') return [pattern.name]
  if (pattern.type === 'ObjectPattern') {
    return pattern.properties.flatMap((prop) => bindingNames(prop.type === 'RestElement' ? prop.argument : prop.value))
  }
  if (pattern.type === 'ArrayPattern') {
    return pattern.elements.filter(Boolean).flatMap(bindingNames)
  }
  if (pattern.type === 'AssignmentPattern') return bindingNames(pattern.left)
  if (pattern.type === 'RestElement') return bindingNames(pattern.argument)
  return []
}

const exportedIdentifierName = (node) => (node.type === 'Identifier' ? node.name : String(node.value))
