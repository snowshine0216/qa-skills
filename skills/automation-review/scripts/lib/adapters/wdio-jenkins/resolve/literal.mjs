// A source expression as plain JSON, statically (SPEC-hand-check F1 shape (b): the arguments of a
// `getCustomAppBody({...})` call). Literals, arrays, objects without spreads, template literals
// whose expressions are string or number constants, and identifiers / member chains that evaluate
// to one of those (evaluate.mjs). Anything else is { ok: false, reason }. Never executes code. Pure.
import { keyName } from './ast.mjs'
import { evaluate, exprText } from './evaluate.mjs'

const MAX_DEPTH = 16
const fail = (reason) => ({ ok: false, reason })
const ok = (value) => ({ ok: true, value })
const isJsonScalar = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v)

const all = (results) => {
  const bad = results.find((r) => !r.ok)
  return bad ?? ok(results.map((r) => r.value))
}

const templateOf = (program, scope, node) => {
  const parts = node.expressions.map((e) => evaluate(program, scope, e))
  const bad = parts.findIndex((p) => p.kind !== 'lit' || !['string', 'number'].includes(typeof p.value))
  if (bad >= 0) return fail(`${exprText(program, scope, node.expressions[bad])} is not a constant`)
  return ok(node.quasis.map((q, i) => `${q.value.cooked}${i < parts.length ? parts[i].value : ''}`).join(''))
}

const objectOf = (program, scope, node, depth) => {
  if (node.properties.some((p) => p.type !== 'Property' || p.computed || keyName(p) === null)) return fail(`${exprText(program, scope, node)} has a spread or computed key`)
  const values = all(node.properties.map((p) => jsonOf(program, scope, p.value, depth + 1)))
  return values.ok ? ok(Object.fromEntries(node.properties.map((p, i) => [keyName(p), values.value[i]]))) : values
}

const referenceOf = (program, scope, node, depth) => {
  const val = evaluate(program, scope, node)
  if (val.kind === 'lit') return isJsonScalar(val.value) ? ok(val.value) : fail(`${exprText(program, scope, node)} is not JSON`)
  if (val.kind === 'obj') return jsonOf(program, val.scope, val.node, depth + 1)
  return fail(val.reason ?? `${exprText(program, scope, node)} is not a constant`)
}

/** @returns {{ ok: true, value } | { ok: false, reason: string }} */
export const jsonOf = (program, scope, node, depth = 0) => {
  if (depth > MAX_DEPTH) return fail('nested too deep')
  switch (node?.type) {
    case 'Literal':
      return isJsonScalar(node.value) ? ok(node.value) : fail(`${node.raw} is not JSON`)
    case 'TemplateLiteral':
      return templateOf(program, scope, node)
    case 'ArrayExpression':
      return node.elements.some((e) => e === null || e.type === 'SpreadElement')
        ? fail(`${exprText(program, scope, node)} has a hole or spread`)
        : all(node.elements.map((e) => jsonOf(program, scope, e, depth + 1)))
    case 'ObjectExpression':
      return objectOf(program, scope, node, depth)
    case 'UnaryExpression':
      return node.operator === '-' && typeof node.argument.value === 'number' ? ok(-node.argument.value) : fail(`${exprText(program, scope, node)} is computed at runtime`)
    case 'Identifier':
    case 'MemberExpression':
      return referenceOf(program, scope, node, depth)
    default:
      return fail(node ? `${exprText(program, scope, node)} is computed at runtime` : 'no value')
  }
}
