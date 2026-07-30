// What a function body's spawns cost, in worst-case milliseconds.
//
// Each entry is either `{ ms, spawns }` — already multiplied by the helper's retry
// count and by every enclosing loop — or `{ unresolved }`, which the caller turns
// into a finding. An entry is never silently dropped: a miss here is exactly how
// the gate stayed green while sixteen real inversions lived in its verify scope.

import { MAX_ATTEMPTS } from '../../test-support/spawnResilient.mjs'
import { childNodes, plainCalleeName } from './ast.mjs'
import { isNamedHelperDefinition, visibleHelpers } from './structure.mjs'
import { LOOP_TYPES, loopIterations, loopProduct } from './loops.mjs'
import { AMBIGUOUS, numericValue, objectProperty } from './values.mjs'

// How many times one call may actually run the child. MAX_ATTEMPTS is IMPORTED,
// not copied: a literal kept in sync by comment would under-count every budget
// in the repo the day someone raises the retry cap.
//
// EXPORTED because it is also the answer to "what is a child process here", and
// the unbounded-exec gate (lib/spawnBudget/unboundedExec.mjs) needs exactly that
// set. Two hand-maintained copies of one family table is how a new family member
// ends up modelled by one gate and invisible to the other.
export const SPAWN_CALL_ATTEMPTS = {
  spawnSync: 1,
  execFileSync: 1,
  execSync: 1,
  spawn: 1,
  spawnResilient: MAX_ATTEMPTS,
}

const NOT_A_NUMBER = (raw) => `spawn timeout \`${raw}\` is not a numeric literal or a numeric const`

// The options argument is the LAST one. Node's own signatures agree for every
// shape in this tree (`spawnSync(cmd, args, options)`, `execSync(cmd, options)`),
// and no call site here passes anything after it.
const optionsArgument = (call) => (call.arguments.length > 1 ? call.arguments.at(-1) : null)

const timeoutOf = (ctx, object) => {
  const property = objectProperty(object, 'timeout')
  if (!property) return null
  if (property.shorthand) return { unresolved: 'a `{ timeout }` shorthand property gives no value to read' }
  const resolved = numericValue(ctx.src, property.value, ctx.numbers)
  return resolved.unresolved ? { unresolved: NOT_A_NUMBER(resolved.unresolved) } : resolved
}

// null means UNBOUNDED — a spawn with no declared timeout at all. That is a real
// defect but a different one, and this gate only checks declared budgets against
// each other; inventing a number here would be a guess dressed as a finding.
const declaredTimeout = (ctx, call) => {
  const argument = optionsArgument(call)
  if (!argument) return null
  if (argument.type === 'ObjectExpression') return timeoutOf(ctx, argument)
  if (argument.type !== 'Identifier') return null
  const resolved = ctx.objects.get(argument.name)
  if (resolved === AMBIGUOUS) return { unresolved: `options \`${argument.name}\` is declared more than once` }
  if (resolved) return timeoutOf(ctx, resolved)
  // An args array in the last position is an unbounded call, not an unreadable one.
  if (ctx.arrays.has(argument.name)) return null
  return { unresolved: `hoisted options object \`${argument.name}\` cannot be resolved` }
}

const uncountableLoop = (what) => ({ unresolved: `a loop's iteration count around ${what} cannot be resolved` })

const spawnEntries = (ctx, call, name, loops) => {
  const declared = declaredTimeout(ctx, call)
  if (declared === null) return []
  if (declared.unresolved) return [declared]
  const factor = loopProduct(loops)
  if (factor === null) return [uncountableLoop(`\`${name}()\``)]
  return [{ ms: declared.ms * attemptsFor(ctx, name) * factor, spawns: factor }]
}

// A helper that takes its timeout as a parameter — `run(args, timeoutMs = 15000)`,
// the shape runEval.test.mjs uses eight times — is only readable from the call
// site. Binding the numeric arguments (and any defaults the call site leaves
// alone) resolves it exactly, where treating the parameter name as an unknown
// const reported eight uncheckable specs that were all perfectly sound.
// Non-numeric parameters are NOT bound: an options object passed positionally
// stays unresolved and loud, because nothing in this tree needs it and guessing
// there would be dataflow analysis by another name.
const numericBindings = (ctx, params, args) => {
  const pairs = params.flatMap((param, index) => {
    const target = param.type === 'AssignmentPattern' ? param.left : param
    const source = args[index] ?? (param.type === 'AssignmentPattern' ? param.right : null)
    if (target.type !== 'Identifier' || !source) return []
    const resolved = numericValue(ctx.src, source, ctx.numbers)
    return resolved?.ms === undefined ? [] : [[target.name, resolved.ms]]
  })
  return pairs.length === 0 ? ctx : { ...ctx, numbers: new Map([...ctx.numbers, ...pairs]) }
}

const helperEntries = (ctx, helper, call, loops, seen) => {
  if (seen.has(helper)) return [] // recursion depth is unbounded; under-count rather than invent one
  const bound = numericBindings(ctx, helper.fn.params, call.arguments)
  const inner = functionEntries(bound, helper.fn, helper.chain, new Set([...seen, helper]))
  if (inner.length === 0) return []
  const factor = loopProduct(loops)
  if (factor === null) return [uncountableLoop(`\`${helper.name}()\``)]
  return inner.map((entry) => (entry.unresolved ? entry : { ms: entry.ms * factor, spawns: entry.spawns * factor }))
}

// How many times this callee may run a child, or undefined if it is not one.
// A promisified alias runs its child once, like every non-retrying member of the
// family.
const attemptsFor = (ctx, name) =>
  SPAWN_CALL_ATTEMPTS[name] ?? (ctx.execAliases.has(name) ? 1 : undefined)

const callEntries = (ctx, node, state) => {
  const name = plainCalleeName(node.callee)
  if (!name) return []
  // A LOCAL definition wins, exactly as JS scoping says. finalReportDispatch.test.mjs
  // declares `const spawn = (stage) => ({ kind: 'spawn', stage })` — a pure event
  // factory — and reading that as child_process.spawn would invent a finding from
  // nothing. Checking the local first also does the right thing for a local wrapper
  // that really does spawn: its body gets scanned instead of being assumed.
  const helper = state.visible.get(name)
  if (helper) return helperEntries(ctx, helper, node, state.loops, state.seen)
  return attemptsFor(ctx, name) === undefined ? [] : spawnEntries(ctx, node, name, state.loops)
}

const scanChildren = (ctx, node, state, bodyState = state) =>
  childNodes(node).flatMap((child) => scanNode(ctx, child, child === node.body ? bodyState : state))

const scanNode = (ctx, node, state) => {
  // A named helper's spawns are credited at its CALL sites. Counting the
  // definition too would charge a body that defines and calls one helper twice —
  // a false positive, the one direction this gate has never had.
  if (isNamedHelperDefinition(node)) return []
  if (LOOP_TYPES.has(node.type)) {
    const factor = loopIterations(node, ctx)
    return scanChildren(ctx, node, state, { ...state, loops: [...state.loops, factor] })
  }
  const own = node.type === 'CallExpression' ? callEntries(ctx, node, state) : []
  return [...own, ...scanChildren(ctx, node, state)]
}

export const functionEntries = (ctx, fn, chain, seen = new Set()) =>
  scanNode(ctx, fn.body, { loops: [], seen, visible: visibleHelpers(ctx.helpers, chain) })
