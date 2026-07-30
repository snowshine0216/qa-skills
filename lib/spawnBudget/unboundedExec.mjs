// Which exec-family calls in a test file start a child with NO measured bound.
//
// This is the SECOND spawn gate, and it exists because the first one is
// structurally blind to this defect. lib/spawnTimeoutBudget.mjs checks declared
// budgets against each other; a spawn that declares none has nothing to check, so
// its `UNBOUNDED-SPAWN` limit is not an oversight but the honest edge of that
// model. The consequence was a property nobody enforced: on 2026-07-30 a merge
// added one unbounded `spawnSync(process.execPath, ...)` to a file that had just
// been taken to zero, and the budget gate stayed green. It was caught by someone
// re-running an ad-hoc inventory script by hand.
//
// Why an unbounded child is a defect and not a style preference: `spawnSync`
// BLOCKS THE WORKER THREAD, and vitest's `testTimeout` is a timer on that same
// thread, so it cannot fire until the sync call returns. An unbounded `spawnSync`
// has no ceiling at all. Measured, not reasoned — on the unbounded tree at 6x
// load, single tests ran 489408ms and 1000768ms against 120000ms budgets. See
// docs/handoffs/2026-07-30-skills-exec-bounds.md.
//
// SCOPE IS TEST FILES ONLY, deliberately. Production `.mjs` carries ~38 exec sites
// that reach real `jira`/`confluence`/`agent-browser` binaries, and a timeout on
// those is a product behaviour change under a slow network, not a test fix. The
// caller supplies the file list; this module never reads a file.
//
// KNOWN LIMITS, named rather than numbered so the list can change under them:
//   MEMBER-CALL — `cp.spawnSync(...)` is a MemberExpression and is not modelled,
//     here or anywhere else in this gate family. No site in this tree uses it.
//   CALLBACK-FORM — the async callback signature (`execFile(cmd, args, cb)`) is
//     not modelled; a trailing callback reads as an unresolvable options
//     argument, which is loud rather than silent. No site in this tree uses it.
//   IMPORTED-HELPER — a helper imported from another module is not followed, so a
//     child it spawns is invisible. Shared with the budget gate, where the longer
//     note lives (lib/spawnTimeoutBudget.mjs). The one live example,
//     `createStrategyTestRepoFixture`, bounds its own children as of 2026-07-30, so
//     what this limit currently hides is bounded — but only by that module's own
//     discipline, which is exactly what a gate is supposed to replace.
//   NON-TEST-HELPERS — a `.mjs` that is not a `.test.mjs` is out of scope even
//     when only tests import it (`test-support/spawnResilient.mjs`). Its spawn
//     takes the options its callers pass, which IS in scope.
//   CONSTANT-SCOPE — inherited from ./values.mjs: block scope is not modelled for
//     constants, so a name declared twice is reported rather than resolved.
// The first four are false NEGATIVES; CONSTANT-SCOPE is loud.

import { isFunction, lineOf, parseSource, plainCalleeName, sourceOf, walk } from './ast.mjs'
import { SPAWN_CALL_ATTEMPTS } from './spawnCost.mjs'
import { collectStructure, visibleHelpers } from './structure.mjs'
import {
  AMBIGUOUS,
  arrayConstants,
  importedConstants,
  numericConstants,
  numericValue,
  objectConstants,
  objectProperty,
  promisifiedExecAliases,
} from './values.mjs'

const FAMILY = new Set(Object.keys(SPAWN_CALL_ATTEMPTS))

// `spawnResilient(command, args, options, { attempts })` puts its options THIRD.
// Reading the last argument there calls a perfectly bounded call unbounded, which
// is how a gate teaches people to stop reading it.
const OPTIONS_INDEX = { spawnResilient: 2 }

const UNBOUNDED = (why) => ({ kind: 'unbounded', why })
const UNRESOLVED = (why) => ({ kind: 'unresolved', why })

const optionsArgument = (call, name) => {
  const fixed = OPTIONS_INDEX[name]
  if (fixed !== undefined) return call.arguments[fixed] ?? null
  // Options can never be argument 0 for any member of this family.
  return call.arguments.length > 1 ? call.arguments.at(-1) : null
}

const timeoutVerdict = (ctx, object) => {
  const property = objectProperty(object, 'timeout')
  if (!property) {
    // A spread may carry the timeout in from somewhere this gate does not read,
    // so "no own timeout property" is only an ABSENCE when there is no spread.
    return object.properties.some((p) => p.type === 'SpreadElement')
      ? UNRESOLVED('its options object is built by spread, so a `timeout` may come from outside this call')
      : UNBOUNDED('its options object declares no `timeout`')
  }
  if (property.shorthand) return UNRESOLVED('a `{ timeout }` shorthand property gives no value to read')
  const resolved = numericValue(ctx.src, property.value, ctx.numbers)
  return resolved.unresolved
    ? UNRESOLVED(`its \`timeout\` \`${resolved.unresolved}\` is not a numeric literal or a numeric const`)
    : null
}

// null means the call carries a resolvable numeric bound. Everything else is a
// finding: `unbounded` for a bound that is absent, `unresolved` for one this gate
// cannot read. An unresolved call is REPORTED, never assumed bounded — reading it
// as clean is precisely how a gate reports zero and means nothing.
const callVerdict = (ctx, call, name) => {
  const argument = optionsArgument(call, name)
  if (!argument) return UNBOUNDED('it passes no options object at all')
  if (argument.type === 'ObjectExpression') return timeoutVerdict(ctx, argument)
  if (argument.type === 'ArrayExpression') return UNBOUNDED('its last argument is an args array, not an options object')
  if (argument.type !== 'Identifier') {
    return UNRESOLVED(`its options argument \`${sourceOf(ctx.src, argument)}\` is neither an object literal nor a name`)
  }
  const resolved = ctx.objects.get(argument.name)
  if (resolved === AMBIGUOUS) return UNRESOLVED(`options \`${argument.name}\` is declared more than once with different values`)
  if (resolved) return timeoutVerdict(ctx, resolved)
  if (ctx.arrays.has(argument.name)) return UNBOUNDED(`its last argument \`${argument.name}\` is an args array, not an options object`)
  return UNRESOLVED(`hoisted options object \`${argument.name}\` cannot be resolved`)
}

// The scopes a node sits in, outermost first — what `visibleHelpers` matches a
// helper's own scope against.
const scopeChainOf = (ancestors) => ancestors.filter((a) => a.type === 'Program' || isFunction(a))

// A helper that takes its bound as a PARAMETER — `run(args, timeoutMs = 15000)`,
// the shape eight specs in runEval.test.mjs use — declares that bound in its
// default: every call site that omits the argument gets that number, so a number
// IS declared and this gate's question is answered.
//
// What a DIFFERENT number passed at a call site costs is the budget gate's
// question, and lib/spawnBudget/spawnCost.mjs binds call-site arguments to answer
// it. That is the division of labour, and it is why resolving the default here is
// not a guess: a parameter with no default stays unresolved and loud, because any
// call site may omit it and leave the child genuinely unbounded.
//
// Outermost first, so an inner function's parameter shadows an outer one's.
const withParameterDefaults = (ctx, ancestors) => {
  const pairs = ancestors.filter(isFunction).flatMap((fn) => fn.params).flatMap((param) => {
    if (param.type !== 'AssignmentPattern' || param.left.type !== 'Identifier') return []
    const resolved = numericValue(ctx.src, param.right, ctx.numbers)
    return resolved?.ms === undefined ? [] : [[param.left.name, resolved.ms]]
  })
  return pairs.length === 0 ? ctx : { ...ctx, numbers: new Map([...ctx.numbers, ...pairs]) }
}

// A LOCAL definition wins, exactly as JS scoping says. `finalReportDispatch` and
// `traceRatchet` both declare a pure `const spawn = (stage) => ({ ... })` event
// factory, and reading those as child processes invents seventeen findings from
// nothing. A local wrapper that really does spawn is not lost by this: its own
// body is walked too, so the real call inside it is reported once, at the one
// place a bound would be written.
const isShadowed = (helpers, ancestors, name) => visibleHelpers(helpers, scopeChainOf(ancestors)).has(name)

const NORMALISE = /\s+/g

const findingFor = (ctx, relativePath, call, name, verdict) => {
  const line = lineOf(ctx.src, call.start)
  const site = sourceOf(ctx.src, call).replace(NORMALISE, ' ')
  return {
    start: call.start,
    file: relativePath,
    line,
    callee: name,
    kind: verdict.kind,
    why: verdict.why,
    site,
    message: `${relativePath}:${line} — \`${name}()\` starts a child process ${verdict.kind === 'unbounded' ? 'with no measured bound' : 'whose bound cannot be read'}: ${verdict.why}`,
  }
}

const analysisContext = (src, ast, relativePath, shared) => ({
  src,
  numbers: numericConstants(ast, importedConstants(ast, relativePath, shared)),
  objects: objectConstants(ast),
  arrays: arrayConstants(ast),
  aliases: promisifiedExecAliases(ast),
})

const unparseable = (relativePath, error) => [{
  start: 0,
  file: relativePath,
  line: 1,
  callee: null,
  kind: 'unresolved',
  why: error.message,
  site: '(unparseable file)',
  message: `${relativePath} — could not be parsed (${error.message}), so its exec sites cannot be checked`,
}]

// Every exec-family call in one file that has no readable bound, in source order.
//
// `shared` is optional and, when given, is `{ module, values }` — the repo-relative
// path of the module measured bounds live in, and its exports. Same contract as
// budgetFindings: no I/O happens here, the caller resolves that module once.
export const unboundedExecFindings = (relativePath, src, shared = null) => {
  let ast
  try {
    ast = parseSource(src)
  } catch (error) {
    // A file this gate cannot parse is a file it cannot check. Reading that as
    // "no unbounded sites" is the fail-open shape the module exists to avoid.
    return unparseable(relativePath, error)
  }
  const { helpers } = collectStructure(ast)
  const ctx = analysisContext(src, ast, relativePath, shared)
  const found = []
  walk(ast, (node, ancestors) => {
    if (node.type !== 'CallExpression') return undefined
    const name = plainCalleeName(node.callee)
    if (!name || (!FAMILY.has(name) && !ctx.aliases.has(name))) return undefined
    if (isShadowed(helpers, ancestors, name)) return undefined
    const verdict = callVerdict(withParameterDefaults(ctx, ancestors), node, name)
    if (verdict) found.push(findingFor(ctx, relativePath, node, name, verdict))
    return undefined
  })
  return found.sort((a, b) => a.start - b.start)
}

const keyOf = ({ file, site }) => `${file}\u0000${site}`

// The ratchet, as pure data. `allow` is `{ <repo-relative path>: [{ site, reason }] }`.
//
//   offenders   — a real site nothing waives. Fails the gate.
//   stale       — a waiver that matches no site. ALSO fails the gate: an entry
//                 that has quietly stopped covering anything reads like a live
//                 waiver to everyone who opens the file, and that is worse than
//                 no entry. This is the half that makes the list one-way.
//   unexplained — a waiver with no written reason. A waiver nobody can evaluate
//                 is a waiver nobody will ever remove.
export const reconcileAllowlist = (findings, allow) => {
  const entries = Object.entries(allow).flatMap(([file, sites]) => sites.map((entry) => ({ file, ...entry })))
  const foundKeys = new Set(findings.map(keyOf))
  const allowedKeys = new Set(entries.map(keyOf))
  return {
    offenders: findings.filter((finding) => !allowedKeys.has(keyOf(finding))),
    stale: entries.filter((entry) => !foundKeys.has(keyOf(entry))),
    unexplained: entries.filter((entry) => typeof entry.reason !== 'string' || entry.reason.trim() === ''),
  }
}
