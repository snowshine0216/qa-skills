// Small AST helpers over acorn ESTree nodes. Pure, read-only.

export const FUNCTION_TYPES = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration'])
const SKIP_KEYS = new Set(['loc', 'start', 'end', 'type', 'raw'])

export const isNode = (v) => v !== null && typeof v === 'object' && typeof v.type === 'string'

const childNodes = (node) =>
  Object.entries(node)
    .filter(([key]) => !SKIP_KEYS.has(key))
    .flatMap(([, v]) => (Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []))

/** Preorder walk (source order); `visit(node, ancestors)`; `enter(node)` false stops descent. */
export const walk = (node, visit, { enter = () => true, ancestors = [] } = {}) => {
  visit(node, ancestors)
  if (!enter(node, ancestors)) return
  childNodes(node).forEach((child) => walk(child, visit, { enter, ancestors: [...ancestors, node] }))
}

/** Every node under `root` matching `pred`, in source order. `skipFunctions` keeps out of nested function bodies. */
export const collect = (root, pred, { skipFunctions = false } = {}) => {
  const out = []
  walk(root, (n, anc) => { if (pred(n, anc)) out.push(n) }, { enter: (n) => !(skipFunctions && n !== root && FUNCTION_TYPES.has(n.type)) })
  return out
}

export const sourceText = (text, node) => text.slice(node.start, node.end)

/** One-line form of a source expression: whitespace collapsed, padding inside brackets and trailing commas dropped. */
export const compact = (s) =>
  s.replace(/\s+/g, ' ')
    .replace(/([([]) /g, '$1')
    .replace(/,? ([)\]])/g, '$1')
    .replace(/, \}/g, ' }')
    .trim()

/** `<word>` → `‹word›` so produced text never looks like a placeholder (contract placeholder rule). */
export const neutralize = (s) => String(s).replace(/<([a-z][\w-]*)>/gi, '‹$1›')

export const propName = (member) => {
  if (member?.type !== 'MemberExpression') return null
  if (!member.computed && member.property.type === 'Identifier') return member.property.name
  return member.computed && member.property.type === 'Literal' && typeof member.property.value === 'string' ? member.property.value : null
}

export const keyName = (prop) => {
  if (prop.computed) return null
  if (prop.key.type === 'Identifier') return prop.key.name
  return prop.key.type === 'Literal' ? String(prop.key.value) : null
}

/** The leftmost identifier of a call/member chain (`since(...).expect(...).toBe` → since). */
export const chainRoot = (node) => {
  if (node?.type === 'CallExpression') return chainRoot(node.callee)
  if (node?.type === 'MemberExpression') return chainRoot(node.object)
  if (node?.type === 'ChainExpression') return chainRoot(node.expression)
  return node?.type === 'Identifier' ? node.name : null
}

/** A string literal or an expression-free template literal → its text, else null. */
export const stringValue = (node) => {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked
  return null
}

/** Any string-ish title: literal, or a template literal's raw text. */
export const titleText = (node, text) => {
  if (node?.type === 'TemplateLiteral') return sourceText(text, node).slice(1, -1)
  return stringValue(node)
}

/** The first non-null `fn(item)`, evaluated lazily in order. */
export const firstMapped = (items, fn) => {
  for (const item of items) {
    const out = fn(item)
    if (out != null) return out
  }
  return null
}
