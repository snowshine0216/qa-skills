import { parse } from 'acorn'

function keyName(node) {
  if (!node || node.computed) return null
  if (node.key?.type === 'Identifier') return node.key.name
  if (['Literal', 'StringLiteral'].includes(node.key?.type) && typeof node.key.value === 'string') {
    return node.key.value
  }
  return null
}

function isFunction(node) {
  return ['FunctionExpression', 'ArrowFunctionExpression'].includes(node?.type)
}

function definitionName(node) {
  if (node.type === 'MethodDefinition') return keyName(node)
  if (['ClassMethod', 'ClassPrivateMethod', 'ObjectMethod', 'TSDeclareMethod'].includes(node.type)) {
    return keyName(node)
  }
  if (node.type === 'PropertyDefinition' && isFunction(node.value)) return keyName(node)
  if (['ClassProperty', 'ObjectProperty'].includes(node.type) && isFunction(node.value)) return keyName(node)
  if (node.type === 'Property' && (node.method || isFunction(node.value))) return keyName(node)
  if (node.type === 'FunctionDeclaration') return node.id?.name || null
  if (node.type === 'VariableDeclarator' && isFunction(node.init)) return node.id?.name || null
  return null
}

function walk(node, definitions) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) {
    node.forEach((item) => walk(item, definitions))
    return
  }
  const name = definitionName(node)
  if (name) definitions.add(name)
  Object.values(node).forEach((child) => walk(child, definitions))
}

function definitionsFromAst(ast) {
  const definitions = new Set()
  walk(ast, definitions)
  return { definitions: [...definitions].sort(), error: null }
}

export function sourceDefinitions(text, { path = '', targetParserFn } = {}) {
  const isTypeScript = /\.tsx?$/.test(path)
  try {
    if (targetParserFn) {
      const ast = targetParserFn(String(text), {
        sourceType: 'unambiguous',
        allowAwaitOutsideFunction: true,
        allowReturnOutsideFunction: true,
        plugins: isTypeScript ? ['typescript', 'jsx'] : ['jsx'],
      })
      return definitionsFromAst(ast)
    }
    if (isTypeScript) {
      return {
        definitions: [],
        error: `target WDIO Babel parser is required to inspect ${path}`,
      }
    }
    const ast = parse(String(text), {
      ecmaVersion: 'latest',
      sourceType: 'module',
      allowHashBang: true,
    })
    return definitionsFromAst(ast)
  } catch (error) {
    return { definitions: [], error: error.message }
  }
}
