// Which exec-family calls in a test file start a node child BELOW NODE_TIMEOUT_MS.
//
// This is the THIRD spawn gate. The first (lib/spawnTimeoutBudget.mjs) checks
// declared budgets against each other. The second (./unboundedExec.mjs) checks
// that a numeric timeout exists at all. Both are structurally blind to this
// defect: `timeout: 10000` on `process.execPath` is a number, so both stay green
// while NODE_TIMEOUT_MS is 20000. That is the hole that let the showStatus flake
// survive — a guessed 10s bound on a node child under load.
//
// SCOPE IS THE NODE CLASS ONLY. `bash`, `git`, Playwright waits, and unknown
// commands stay on today's "a number exists" rule. Wrong guesses are worse than
// silence: a finding against a git child at 4000ms would train people to ignore
// this gate.
//
// Unresolved timeouts are unboundedExec's job. If this scanner cannot read the
// number, or cannot classify the command, it emits nothing. The caller supplies
// the file list and the shared bounds; this module never reads a file.

import { isFunction, lineOf, parseSource, plainCalleeName, sourceOf, walk } from './ast.mjs'
import { SPAWN_CALL_ATTEMPTS } from './spawnCost.mjs'
import { collectStructure, visibleHelpers } from './structure.mjs'
import {
  AMBIGUOUS,
  importedConstants,
  numericConstants,
  numericValue,
  objectConstants,
  objectProperty,
  promisifiedExecAliases,
} from './values.mjs'
import { isNodeClassCommand, localExecPathNames } from './nodeCommand.mjs'

const FAMILY = new Set(Object.keys(SPAWN_CALL_ATTEMPTS))

// `spawnResilient(command, args, options, { attempts })` puts its options THIRD.
// Same as unboundedExec.mjs — reading the last argument here would miss a
// present timeout and stay silent, which is the fail-open shape.
const OPTIONS_INDEX = { spawnResilient: 2 }

const NORMALISE = /\s+/g

const optionsArgument = (call, name) => {
  const fixed = OPTIONS_INDEX[name]
  if (fixed !== undefined) return call.arguments[fixed] ?? null
  return call.arguments.length > 1 ? call.arguments.at(-1) : null
}

const timeoutMsFromObject = (ctx, object) => {
  const property = objectProperty(object, 'timeout')
  if (!property || property.shorthand) return null
  const resolved = numericValue(ctx.src, property.value, ctx.numbers)
  return typeof resolved?.ms === 'number' ? resolved.ms : null
}

const timeoutMsOf = (ctx, call, name) => {
  const argument = optionsArgument(call, name)
  if (!argument) return null
  if (argument.type === 'ObjectExpression') return timeoutMsFromObject(ctx, argument)
  if (argument.type !== 'Identifier') return null
  const resolved = ctx.objects.get(argument.name)
  if (!resolved || resolved === AMBIGUOUS) return null
  return timeoutMsFromObject(ctx, resolved)
}

const scopeChainOf = (ancestors) => ancestors.filter((a) => a.type === 'Program' || isFunction(a))

const isShadowed = (helpers, ancestors, name) => visibleHelpers(helpers, scopeChainOf(ancestors)).has(name)

const withParameterDefaults = (ctx, ancestors) => {
  const pairs = ancestors.filter(isFunction).flatMap((fn) => fn.params).flatMap((param) => {
    if (param.type !== 'AssignmentPattern' || param.left.type !== 'Identifier') return []
    const resolved = numericValue(ctx.src, param.right, ctx.numbers)
    return resolved?.ms === undefined ? [] : [[param.left.name, resolved.ms]]
  })
  return pairs.length === 0 ? ctx : { ...ctx, numbers: new Map([...ctx.numbers, ...pairs]) }
}

const analysisContext = (src, ast, relativePath, shared) => ({
  src,
  numbers: numericConstants(ast, importedConstants(ast, relativePath, shared)),
  objects: objectConstants(ast),
  execPathNames: localExecPathNames(ast),
  aliases: promisifiedExecAliases(ast),
})

const classFloorOf = (shared) => {
  const floor = shared?.values?.NODE_TIMEOUT_MS
  return Number.isInteger(floor) && floor >= 0 ? floor : null
}

const findingFor = (ctx, relativePath, call, name, ms, floor) => {
  const line = lineOf(ctx.src, call.start)
  const site = sourceOf(ctx.src, call).replace(NORMALISE, ' ')
  const why = `its timeout ${ms} is below the node-class floor NODE_TIMEOUT_MS (${floor})`
  return {
    start: call.start,
    file: relativePath,
    line,
    callee: name,
    kind: 'below-class',
    why,
    site,
    message: `${relativePath}:${line} — \`${name}()\` starts a node-class child whose bound is below NODE_TIMEOUT_MS (${floor}): ${why}`,
  }
}

const familyName = (ctx, node) => {
  const name = plainCalleeName(node.callee)
  if (!name) return null
  return FAMILY.has(name) || ctx.aliases.has(name) ? name : null
}

const scanCall = (ctx, helpers, node, ancestors, relativePath, floor) => {
  const name = familyName(ctx, node)
  if (!name || isShadowed(helpers, ancestors, name)) return null
  if (!isNodeClassCommand(node.arguments[0], ctx.execPathNames)) return null
  const ms = timeoutMsOf(withParameterDefaults(ctx, ancestors), node, name)
  return typeof ms === 'number' && ms < floor ? findingFor(ctx, relativePath, node, name, ms, floor) : null
}

export const classFloorFindings = (relativePath, src, shared = null) => {
  const floor = classFloorOf(shared)
  if (floor === null) return []
  let ast
  try {
    ast = parseSource(src)
  } catch {
    return []
  }
  const { helpers } = collectStructure(ast)
  const ctx = analysisContext(src, ast, relativePath, shared)
  const found = []
  walk(ast, (node, ancestors) => {
    if (node.type === 'CallExpression') {
      const finding = scanCall(ctx, helpers, node, ancestors, relativePath, floor)
      if (finding) found.push(finding)
    }
    return undefined
  })
  return found.sort((a, b) => a.start - b.start)
}
