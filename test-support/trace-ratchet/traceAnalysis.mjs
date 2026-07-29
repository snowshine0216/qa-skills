// The trace ratchet's measurement (plan S11 §2). PURE — every function here
// takes source text and returns findings; the file walk belongs to the CLI and
// the gate test.
//
// WHAT THIS IS FOR. The trace channel is instrumented by hand at every dispatch
// branch and every spawn site, and BOTH of its failure modes are silent:
//
//   * spawnAgents.mjs derives its context as `runDir: opts?.runDir ?? null`,
//     and onDispatch/onCompletion return early on null. A spawn site that
//     forgets to thread `runDir` still dispatches a subagent and still costs
//     the tokens — and writes no `llm` record at all. The run reads as a run
//     that never called an agent.
//   * A dispatch branch added outside the `beginPhaseTrace` / `runStageTraced`
//     bracket loses the `stage` lifecycle AND the `invocation` record, so the
//     parameters that phase actually ran with are gone too.
//
// Neither shows up as an error anywhere. That is exactly the class of thing a
// ratchet is for: nothing detects the regression at runtime, so the tree itself
// has to be measured.
//
// Parse failures PROPAGATE, the same rule parse.mjs states: a file that could
// not be read must never count as an instrumented one.
import { parseModuleSource } from '../qpo-ratchet/parse.mjs'

// Only a bare identifier callee is recognised. `mod.runSingleAgent(...)` is not
// how any call site in this repo is written, and pretending to resolve member
// expressions would mean guessing at what an object is.
const calleeName = (node) => (node.callee?.type === 'Identifier' ? node.callee.name : null)

const isAstNode = (value) => value !== null && typeof value === 'object' && typeof value.type === 'string'

const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'])

/**
 * Every call expression in `ast`, each carrying the chain of functions it sits
 * inside (outermost first). The chain is what lets a caller ask "is this call
 * inside something that opened a trace" without a second walk.
 */
function collectCalls(ast) {
  const found = []

  const visit = (node, fnChain) => {
    const chain = FUNCTION_TYPES.has(node.type) ? [...fnChain, node] : fnChain
    if (node.type === 'CallExpression') found.push({ node, fnChain: chain })

    for (const [key, value] of Object.entries(node)) {
      if (key === 'loc') continue
      if (Array.isArray(value)) value.filter(isAstNode).forEach((item) => visit(item, chain))
      else if (isAstNode(value)) visit(value, chain)
    }
  }

  visit(ast, [])
  return found
}

/** The set of bare-identifier callees invoked anywhere inside one function. */
function calleesWithin(fnNode) {
  return new Set(collectCalls(fnNode).map(({ node }) => calleeName(node)).filter(Boolean))
}

// A property named `key`, whether written `{ runDir }` or `{ runDir: x }`.
// A computed key (`{ [k]: v }`) is deliberately NOT matched: its name is not
// knowable here, which is what makes the object unverifiable rather than
// compliant.
const hasKey = (objectNode, key) => objectNode.properties.some((prop) =>
  prop.type === 'Property' && !prop.computed
  && ((prop.key.type === 'Identifier' && prop.key.name === key)
    || (prop.key.type === 'Literal' && prop.key.value === key)))

const hasSpread = (objectNode) => objectNode.properties.some((prop) => prop.type === 'SpreadElement')

/**
 * Pure: every registered spawn call in one module, split three ways.
 *
 * `untraced` is the ratcheted violation set. `unverifiable` is NEVER baselined
 * — the same rule facadeImportAnalysis applies to unresolvable chains. A call
 * whose options object the analysis could not read is a question, and letting
 * `--update` bank it would silently turn "could not check" into "checked and
 * fine".
 */
export function findSpawnSites(source, path, { spawnFunctions, requiredOption }) {
  const ast = parseModuleSource(source, path)
  // `optionsIndex` is part of the registry, not inferred from the call: the
  // options object is the LAST PARAMETER of the declared signature, and reading
  // the last ARGUMENT instead would classify `runSourceFamilyAgents(agents)` —
  // where the options parameter simply defaulted to {} — by looking at the
  // agents array.
  const registered = new Map(spawnFunctions.map((fn) => [fn.name, fn.optionsIndex]))

  const untraced = []
  const unverifiable = []
  let total = 0

  const missing = (line, callee) => untraced.push({ path, line, callee, reason: `no ${requiredOption} in the options object` })

  for (const { node } of collectCalls(ast)) {
    const callee = calleeName(node)
    if (!callee || !registered.has(callee)) continue
    total += 1

    const line = node.loc.start.line
    const optionsIndex = registered.get(callee)
    const options = node.arguments[optionsIndex]

    // The argument was not passed at all, so the parameter took its default and
    // there is nothing to read. A definite miss, not an unreadable one.
    if (options === undefined) {
      missing(line, callee)
      continue
    }
    if (options.type !== 'ObjectExpression') {
      unverifiable.push({ path, line, callee, reason: `the options argument is not an object literal, so ${requiredOption} cannot be checked here` })
      continue
    }
    if (hasKey(options, requiredOption)) continue
    if (hasSpread(options)) {
      unverifiable.push({ path, line, callee, reason: `the options object is built with a spread, so ${requiredOption} cannot be checked here` })
      continue
    }
    missing(line, callee)
  }

  return { untraced, unverifiable, total }
}

/**
 * Pure: every call to a dispatcher's routing symbol that is not inside a
 * function which also opens the trace bracket.
 *
 * ANY enclosing function counts, not only the innermost. A routing call inside
 * a `.map()` callback inside a bracketed function is bracketed — the trace is
 * open for the whole of the outer call — and demanding the innermost function
 * open its own would make the real `Promise.all(ids.map(...))` shape a
 * violation.
 */
export function findDispatchViolations(source, path, { routing, bracket }) {
  const ast = parseModuleSource(source, path)

  return collectCalls(ast)
    .filter(({ node }) => calleeName(node) === routing)
    .filter(({ fnChain }) => !fnChain.some((fn) => calleesWithin(fn).has(bracket)))
    .map(({ node }) => ({
      path,
      line: node.loc.start.line,
      routing,
      bracket,
      reason: `${routing} is called outside any function that opens a ${bracket} bracket`,
    }))
}

/** Pure: how many trace records one module can still write. Calls only — an
 * import specifier is not an emitter, and counting it would make a module that
 * imports the writer and never uses it look instrumented. */
export function countTraceEmitters(source, path, emitters) {
  const registered = new Set(emitters)
  return collectCalls(parseModuleSource(source, path))
    .filter(({ node }) => registered.has(calleeName(node)))
    .length
}

const byPathLine = (left, right) => (left.path === right.path ? left.line - right.line : left.path < right.path ? -1 : 1)

/**
 * Pure: the whole measurement over sources the caller already read.
 *
 * `sources` is `{ path, source }[]`. The result is the Findings shape
 * traceRatchet.mjs compares against a baseline, with every list sorted so two
 * runs over one tree produce identical findings regardless of walk order.
 */
export function deriveTraceFindings(sources, scope) {
  const spawns = sources.map(({ path, source }) =>
    findSpawnSites(source, path, { spawnFunctions: scope.spawnFunctions, requiredOption: scope.requiredSpawnOption }))

  return {
    untracedSpawnSites: spawns.flatMap((result) => result.untraced).sort(byPathLine),
    unverifiableSpawnSites: spawns.flatMap((result) => result.unverifiable).sort(byPathLine),
    // EVERY module is checked against EVERY dispatcher, not only the module a
    // dispatcher is declared in. `stageHandlerFor` is exported, so a second
    // dispatcher living somewhere else is a real shape — and it is the shape
    // that matters most, because a dispatcher nobody knew existed is exactly
    // the one nobody thought to bracket. `routePhase` is module-private, so
    // checking every file for it costs nothing and cannot go stale if that
    // changes.
    untracedDispatch: (scope.dispatchers ?? [])
      .flatMap((dispatcher) => sources.flatMap(({ path, source }) => findDispatchViolations(source, path, dispatcher)))
      .sort(byPathLine),
    traceEmitters: sources
      .map(({ path, source }) => ({ path, count: countTraceEmitters(source, path, scope.traceEmitters) }))
      .filter((row) => row.count > 0)
      .sort((left, right) => (left.path < right.path ? -1 : 1)),
  }
}
