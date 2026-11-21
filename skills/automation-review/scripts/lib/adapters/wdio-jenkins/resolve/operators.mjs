// Operators for evaluate.mjs (SPEC-hand-check F1h), pure. Never executes code.
//   - a template literal (`${a}${b}`) and a `+` chain of joinable values (pieces.mjs): a string
//     constant, or an `envTemplate` when a piece is the CI user or the base URL; `+` of two numbers
//     adds them;
//   - `c ? a : b`, `a || b`, `a ?? b`, `a && b` on a constant left side or test.
// `evaluate` is passed in (explicit dependency, no import cycle).
import { joinedPieces, joinedValue } from './pieces.mjs'

const at = (node, scope, meta) => ({ line: node.loc.start.line, module: scope.module, meta })

/** A template literal with expressions: a string constant, an `envTemplate`, or unknown. */
export const templateValue = ({ program, scope, node, meta, depth, evaluate, runtime }) => {
  const parts = node.expressions.map((e) => evaluate(program, scope, e, {}, depth + 1))
  const values = node.quasis.flatMap((q, i) => [{ kind: 'lit', value: q.value.cooked }, ...(i < parts.length ? [parts[i]] : [])])
  const pieces = joinedPieces(values)
  return pieces ? joinedValue(pieces, at(node, scope, meta)) : runtime
}

const isNumber = (v) => v.kind === 'lit' && typeof v.value === 'number'

/** `a + b`: numbers add; otherwise the joined pieces (string concatenation), else unknown. */
export const plusValue = ({ program, scope, node, meta, depth, evaluate, runtime }) => {
  if (node.operator !== '+') return runtime
  const left = evaluate(program, scope, node.left, {}, depth + 1)
  const right = evaluate(program, scope, node.right, {}, depth + 1)
  if (isNumber(left) && isNumber(right)) return { ...left, value: left.value + right.value, line: node.loc.start.line, chain: meta.chain ?? null }
  const pieces = joinedPieces([left, right])
  return pieces ? joinedValue(pieces, at(node, scope, meta)) : runtime
}

const LOGICAL = Object.freeze({
  '||': (left) => Boolean(left),
  '&&': (left) => !left,
  '??': (left) => left !== null && left !== undefined,
})

/** `c ? a : b` and `a || b` / `a && b` / `a ?? b` decided on a constant test or left side. */
export const choiceValue = ({ program, scope, node, meta, depth, evaluate, runtime }) => {
  const isConditional = node.type === 'ConditionalExpression'
  const decide = evaluate(program, scope, isConditional ? node.test : node.left, isConditional ? {} : meta, depth + 1)
  if (decide.kind !== 'lit') return runtime
  if (isConditional) return evaluate(program, scope, decide.value ? node.consequent : node.alternate, meta, depth + 1)
  const keepLeft = LOGICAL[node.operator]?.(decide.value)
  if (keepLeft === undefined) return runtime
  return keepLeft ? decide : evaluate(program, scope, node.right, meta, depth + 1)
}
