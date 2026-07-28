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
import { namesForDeclaration, identifierName } from './astDeclarationNames.mjs'
import { extractModuleFacts } from './facadeImportExtraction.mjs'
import { QPO_SCOPE } from './scopes.mjs'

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
  const facts = extractModuleFacts(source, filePath)
  return {
    path: filePath,
    lines,
    sideEffects: classifySideEffects(source, filePath),
    exports: extractExportNames(ast),
    internalImports: internalImportsFor(filePath, graph),
    importedBindings: facts.importedBindings,
    exportBindings: {
      physicalNames: facts.physicalNames,
      namedReexports: facts.namedReexports,
      starReexports: facts.starReexports,
      namespaceReexports: facts.namespaceReexports,
    },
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
export async function buildInventory(repoRoot, scope = QPO_SCOPE) {
  const files = await listProductionModules(repoRoot, scope)
  const graph = await buildImportGraph(repoRoot, files, scope)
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
  return statement.specifiers.map((spec) => identifierName(spec.exported))
}
