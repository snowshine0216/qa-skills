// Pure per-module fact extraction for the qa-plan-orchestrator facade-routed-
// import check. extractModuleFacts(source, filePath) parses once (reusing
// parse.mjs's fail-closed acorn wrapper, same as every sibling extractor in
// this directory) and returns two things about ONE module:
//
//   importedBindings — every name a static `import` statement pulls in, with
//   the line it was imported on and where it came from.
//
//   physicalNames / namedReexports / starReexports / namespaceReexports —
//   how this module's OWN exports break down: names it genuinely declares
//   (`export function X`, `export const X`, `export class X`, a local
//   declaration later exported via `export { X }`, or `export default`) vs.
//   names it merely forwards from elsewhere.
//
// The forwarding classification handles BOTH re-export spellings this
// codebase actually uses: the direct `export { a as b } from '...'` form, AND
// the much more common two-statement idiom `import { a } from '...'; ...
// export { a }` — a bare local export whose local name was never declared in
// this module, only imported into it. Treating the second form as anything
// other than a forward (e.g. as "not found") would make every real facade in
// this codebase (which is written exactly this way) invisible to the check.
//
// No I/O — buildModuleRecord (inventory.mjs) is the caller that already reads
// each file's source once.

import { parseModuleSource } from './parse.mjs'
import { namesForDeclaration, identifierName } from './astDeclarationNames.mjs'

const IMPORT_DEFAULT = 'ImportDefaultSpecifier'
const IMPORT_NAMESPACE = 'ImportNamespaceSpecifier'

/** Pure. Parses `source` once and returns this module's import + export
 * facts together. Propagates ModuleParseError on a syntax error. */
export function extractModuleFacts(source, filePath) {
  const ast = parseModuleSource(source, filePath)
  const importedBindings = extractImportedBindings(ast)
  return { importedBindings, ...extractExportBindings(ast, importedBindings) }
}

function extractImportedBindings(ast) {
  return ast.body
    .filter((stmt) => stmt.type === 'ImportDeclaration')
    .flatMap((stmt) => stmt.specifiers.map((spec) => bindingForSpecifier(stmt, spec)))
}

function bindingForSpecifier(stmt, spec) {
  const shared = { source: stmt.source.value, line: stmt.loc.start.line, local: spec.local.name }
  if (spec.type === IMPORT_DEFAULT) return { ...shared, kind: 'default', imported: 'default' }
  if (spec.type === IMPORT_NAMESPACE) return { ...shared, kind: 'namespace', imported: null }
  return { ...shared, kind: 'named', imported: identifierName(spec.imported) }
}

function extractExportBindings(ast, importedBindings) {
  const importedByLocal = new Map(importedBindings.map((b) => [b.local, b]))
  const locallyDeclared = collectLocallyDeclaredNames(ast)
  const acc = { physicalNames: new Set(), namedReexports: [], starReexports: [], namespaceReexports: [] }
  ast.body.forEach((stmt) => classifyExportStatement(stmt, { importedByLocal, locallyDeclared }, acc))
  return { ...acc, physicalNames: [...acc.physicalNames].sort() }
}

function classifyExportStatement(stmt, context, acc) {
  if (stmt.type === 'ExportDefaultDeclaration') {
    acc.physicalNames.add('default')
    return
  }
  if (stmt.type === 'ExportAllDeclaration') {
    if (stmt.exported) acc.namespaceReexports.push({ exportedName: identifierName(stmt.exported), from: stmt.source.value })
    else acc.starReexports.push(stmt.source.value)
    return
  }
  if (stmt.type === 'ExportNamedDeclaration') classifyNamedExport(stmt, context, acc)
}

function classifyNamedExport(stmt, context, acc) {
  if (stmt.declaration) {
    namesForDeclaration(stmt.declaration).forEach((n) => acc.physicalNames.add(n))
    return
  }
  stmt.specifiers.forEach((spec) => classifyNamedSpecifier(stmt, spec, context, acc))
}

// A local (no `from`) specifier's local name is either a genuine declaration
// in this module (physical) or an imported binding merely being forwarded
// (a re-export, or — if the import itself was a namespace import — a whole-
// module namespace forward, same shape as `export * as ns from`). Anything
// else (e.g. a name bound some other way entirely) is left unclassified so
// resolution reports it unresolvable rather than silently treating it as
// physical.
function classifyNamedSpecifier(stmt, spec, { importedByLocal, locallyDeclared }, acc) {
  const exportedName = identifierName(spec.exported)
  const localName = identifierName(spec.local)
  if (stmt.source) {
    acc.namedReexports.push({ exportedName, importedName: localName, from: stmt.source.value })
    return
  }
  if (locallyDeclared.has(localName)) {
    acc.physicalNames.add(exportedName)
    return
  }
  const imported = importedByLocal.get(localName)
  if (!imported) return
  if (imported.kind === 'namespace') acc.namespaceReexports.push({ exportedName, from: imported.source })
  else acc.namedReexports.push({ exportedName, importedName: imported.imported, from: imported.source })
}

function collectLocallyDeclaredNames(ast) {
  const names = new Set()
  ast.body.forEach((stmt) => declarationNamesForStatement(stmt).forEach((n) => names.add(n)))
  return names
}

function declarationNamesForStatement(stmt) {
  if (stmt.type === 'FunctionDeclaration' || stmt.type === 'ClassDeclaration' || stmt.type === 'VariableDeclaration') {
    return namesForDeclaration(stmt)
  }
  if (stmt.type === 'ExportNamedDeclaration' && stmt.declaration) return namesForDeclaration(stmt.declaration)
  return []
}
