// Conservative node-class command inference for the class-floor gate.
//
// Wrong guesses are worse than silence: a finding against `bash` or an imported
// identifier would train people to ignore the gate. Only three shapes count —
// `process.execPath`, the string literal `'node'`, and a local `const NODE =
// process.execPath` — and imported names are never followed.

import { walk } from './ast.mjs'

const isExecPathMember = (node) =>
  node?.type === 'MemberExpression' &&
  node.computed === false &&
  node.object?.type === 'Identifier' &&
  node.object.name === 'process' &&
  node.property?.type === 'Identifier' &&
  node.property.name === 'execPath'

// File-wide, because this gate family does not model block scope for constants.
// Two declarations of one name that do not agree are dropped rather than guessed.
export const localExecPathNames = (ast) => {
  const found = new Map()
  walk(ast, (node) => {
    if (node.type !== 'VariableDeclarator' || node.id?.type !== 'Identifier' || !node.init) return undefined
    const name = node.id.name
    const flag = isExecPathMember(node.init)
    if (!found.has(name)) found.set(name, flag)
    else if (found.get(name) !== flag) found.set(name, false)
    return undefined
  })
  return new Set([...found].flatMap(([name, flag]) => (flag ? [name] : [])))
}

export const isNodeClassCommand = (arg, execPathNames) => {
  if (!arg) return false
  if (isExecPathMember(arg)) return true
  if (arg.type === 'Literal' && arg.value === 'node') return true
  return arg.type === 'Identifier' && execPathNames.has(arg.name)
}
