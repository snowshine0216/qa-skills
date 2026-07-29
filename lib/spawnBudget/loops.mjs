// How many times does this loop run its body?
//
// This is the question that cost a full wrong pass. `runStageRetry.test.mjs:568`
// reads as three spawn sites and executes SEVEN, because two of them sit inside
// `for (let i = 0; i < 3; i++)`. Counting the body once is the silent
// under-count that let all sixteen inversions through a green gate, so an
// unresolvable count is reported as UNCHECKABLE (null) instead of assumed to be 1.

import { countedElements, numericValue } from './values.mjs'

export const LOOP_TYPES = new Set([
  'ForStatement',
  'ForOfStatement',
  'ForInStatement',
  'WhileStatement',
  'DoWhileStatement',
])

const initialValue = (init, numbers) => {
  if (init?.type !== 'VariableDeclaration' || init.declarations.length !== 1) return null
  const resolved = numericValue('', init.declarations[0].init, numbers)
  return resolved?.ms ?? null
}

// `i++`, `++i`, and `i += 1`. Any other step makes the trip count a guess.
const isUnitStep = (update) => {
  if (update?.type === 'UpdateExpression') return update.operator === '++'
  return (
    update?.type === 'AssignmentExpression' &&
    update.operator === '+=' &&
    update.right?.type === 'Literal' &&
    update.right.value === 1
  )
}

const countedForStatement = (node, numbers) => {
  if (node.test?.type !== 'BinaryExpression' || !isUnitStep(node.update)) return null
  if (node.test.operator !== '<' && node.test.operator !== '<=') return null
  const start = initialValue(node.init, numbers)
  const bound = numericValue('', node.test.right, numbers)
  if (start === null || bound?.ms === undefined) return null
  return Math.max(0, bound.ms - start + (node.test.operator === '<=' ? 1 : 0))
}

// null means "this gate cannot count it", which is a finding, not a pass.
export const loopIterations = (node, { numbers, arrays }) => {
  if (node.type === 'ForStatement') return countedForStatement(node, numbers)
  if (node.type === 'ForOfStatement') return countedElements(node.right, arrays)
  return null
}

// Product of the enclosing loops' trip counts, or null if any is uncountable.
export const loopProduct = (factors) =>
  factors.reduce((product, factor) => (product === null || factor === null ? null : product * factor), 1)
