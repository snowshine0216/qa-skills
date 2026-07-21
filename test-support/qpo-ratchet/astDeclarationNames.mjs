// Shared pure AST helpers for reading declaration/binding names off an
// already-parsed acorn ESTree node. Extracted out of inventory.mjs (which
// needed this for its flat `exports` list) so facadeImportExtraction.mjs
// (WS0-facade) can reuse the exact same logic for classifying physical vs
// re-exported names, rather than a second hand-maintained copy drifting from
// the first. No I/O, no parsing here — callers already hold an AST node.

/**
 * Pure. Every bound name a declaration (FunctionDeclaration, ClassDeclaration,
 * or VariableDeclaration) introduces. A function/class expression declaration
 * with no id (only possible for `export default`, which never reaches this
 * helper) yields no names.
 */
export function namesForDeclaration(declaration) {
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
export function bindingNames(pattern) {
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

/** Pure. An export/import specifier's name node is either a plain Identifier
 * or (only reachable for a string-named export, e.g. `export { "a-b" as c }`)
 * a string Literal. */
export const identifierName = (node) => (node.type === 'Identifier' ? node.name : String(node.value))
