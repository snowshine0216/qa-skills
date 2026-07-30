// Pure parsing for the spawn-timeout-budget gate (see lib/tests/spawn-timeout-budget.test.mjs).
//
// A test that spawns child processes has TWO budgets: vitest's per-test timeout,
// and the `timeout:` it passes to each spawn. When the SUM of the spawn budgets
// exceeds the test's own budget, the test cannot survive its own worst case — it
// is guaranteed to fail once spawns slow down, no matter how correct the code is.
//
// This is not the same defect as a slow test. Raising a timeout to fix a genuinely
// slow-but-correct run masks information; this module is about arithmetic that can
// never hold. It was filed as #374, where one test issued three sequential 30s
// spawns inside a single 30s test — a 90s worst case against a 30s budget — and
// was misread as environmental flakiness for several full-suite runs.
//
// The rule: sum(spawn timeouts x attempts x loop trips) + 5000ms of setup headroom
// <= that body's own vitest budget. Hooks are checked against hookTimeout, tests
// against testTimeout.
//
// No I/O here: callers supply the source text.
//
// WHY IT WAS REBUILT ON AN AST. This gate was GREEN for the entire time sixteen
// real inversions lived in its own verify scope, one of which was caught timing
// out at 30877ms in a nine-run load proof. The mechanism was never the limit the
// handoff of the day blamed (unbounded spawns) — it was spawns reached through a
// HELPER, plus hooks the model did not contain, plus a rule too weak to reject
// `sum == budget`. See docs/handoffs/2026-07-29-spawn-budget-inversions.md.
//
// WHAT IT NOW RESOLVES, each of which was previously a silent miss:
//   - spawns reached through a module-level OR `describe`-scoped helper, following
//     helper-to-helper chains, with a cycle guard
//   - the curried `it.each([...])(name, fn)` form. The old KNOWN LIMITS block
//     claimed this worked. It did not: the block ended at the close of the TABLE,
//     so the spec body was never scanned, and three specs went 60000-against-30000
//     in markCheckCli.test.mjs until a 6x load run found them
//   - options objects hoisted to a variable, module-level or inside the test body
//   - `beforeEach` / `beforeAll` / `afterEach` / `afterAll`, against hookTimeout
//   - loop trip counts, so `for (let i = 0; i < 3; i++)` around two helpers is
//     charged as six spawns and not two
//   - the bare async `spawn()`
//   - a numeric const with a trailing comment or semicolon
//   - `const execFileP = promisify(execFile)` — a child process under a name the
//     family table never knew. 33 calls across five lib/strategy-test files reach
//     git that way, all inside a `beforeEach`
//   - a LOCAL declaration shadowing a family name, so finalReportDispatch's pure
//     `const spawn = (stage) => ({ ... })` event factory is not read as a child
//   - a numeric const IMPORTED from the one module measured bounds live in, so a
//     bound no longer has to be restated in every file that uses it. The gate
//     still performs no I/O: the caller resolves that module and passes the values
//     in. Seventy files were about to carry seventy copies of one number
//
// Note what the imported-const resolution is NOT: it does not make the gate read
// arbitrary modules. Exactly one module's values are supplied, only names actually
// imported from it resolve, and a local declaration of the same name still wins.
//
// THE OTHER HALF OF THE JOB, and where the line between them falls. This module
// checks declared budgets against each other: it can only compare numbers that
// EXIST. Whether they exist at all is a different question with a different gate —
// lib/spawnBudget/unboundedExec.mjs, walked by lib/tests/unbounded-exec.test.mjs —
// which fails on any exec-family call in a `.test.mjs` that carries no readable
// `timeout`. Neither subsumes the other:
//
//   - a bounded spawn whose budget does not fit is invisible to that gate and is
//     exactly what this one is for;
//   - an unbounded spawn has no number to check and is invisible to this one.
//
// Both gates share this directory's AST plumbing and ONE family table
// (`SPAWN_CALL_ATTEMPTS` in ./spawnBudget/spawnCost.mjs), so a new member of the
// spawn family cannot be modelled by one and unknown to the other.
//
// KNOWN LIMITS (deliberate, and named because a gate that overstates its reach is
// worse than one that admits it). This is a FLOOR, not a proof of absence.
//
// They carry NAMES, not numbers, on purpose: the previous list was numbered, three
// of those numbers are now obsolete, and every comment across the repo that cited
// "limit #1" or "limit #4" had to be hand-corrected. A name survives the list
// changing under it.
//
//   IMPORTED-HELPER — a helper imported from another module is not followed.
//     It is invisible to the unbounded-exec gate for the same reason, so this one
//     is a limit of the SYSTEM and not just of this module. STILL OPEN.
//     The live example is `createStrategyTestRepoFixture` in
//     skills/qa-browser-test/scripts/test/testHelpers.mjs. What it hides shrank on
//     2026-07-30 without the limit moving: it used to run EIGHT UNBOUNDED execs on
//     every call, and now builds a template once per worker and hands out one
//     BOUNDED `cp` clone per call, every exec capped at SMALL_BINARY_TIMEOUT_MS.
//     So the residual false negative is "a bounded child this arithmetic does not
//     sum", not "an unbounded child nobody can see" — which is why closing this was
//     judged separable rather than urgent. Closing it means resolving a specifier,
//     parsing the target, giving it its own constant/helper scope, and handling
//     recursion and cycles; ./spawnBudget/structure.mjs and ./values.mjs are
//     single-file by construction and `importedConstants` is deliberately scoped to
//     ONE supplied module. That is its own piece of work, not a follow-on edit.
//   TAGGED-TEMPLATE-EACH — `it.each\`...\`` tables are not matched; the call form
//     `it.each([...])(...)` is. No site in this tree uses the tagged form.
//   UNBOUNDED-SPAWN — a spawn with NO `timeout` at all is unbounded, and this gate
//     only checks declared budgets against each other. Inventing a bound would be
//     a guess dressed as a finding.
//     NO LONGER A LIMIT OF THE SYSTEM, only of this module: since 2026-07-30 it is
//     lib/tests/unbounded-exec.test.mjs that fails the build on an unbounded exec
//     site, with its own ratchet in test-support/unboundedExecAllowlist.json. Do
//     not re-litigate this line as a gap here — the gap moved, it did not close by
//     being restated. What made the split necessary: `origin/main` #509 added one
//     unbounded `spawnSync(process.execPath, ...)` to a file another branch had
//     just taken to zero, and THIS gate stayed green through the merge, because an
//     unbounded spawn is precisely what this limit says it does not model.
//   ARRAY-METHOD-ITERATION — `[a, b].forEach(() => spawn())` is counted ONCE. Only
//     `for` and `for-of` carry a trip count. No such site exists today.
//   HELPER-RECURSION — a helper cycle is counted one level deep.
//   CONSTANT-SCOPE — block scope is not modelled for constants. A name declared
//     twice with two DIFFERENT values is reported rather than resolved per scope.
//
// All but CONSTANT-SCOPE are false NEGATIVES (misses); CONSTANT-SCOPE is loud.
// Tracked in TODOS.md.

import { lineOf, parseSource } from './spawnBudget/ast.mjs'
import { collectStructure } from './spawnBudget/structure.mjs'
import { functionEntries } from './spawnBudget/spawnCost.mjs'
import {
  arrayConstants,
  importedConstants,
  numericConstants,
  objectConstants,
  promisifiedExecAliases,
} from './spawnBudget/values.mjs'
import {
  DEFAULT_HOOK_TIMEOUT_MS,
  DEFAULT_TEST_TIMEOUT_MS,
  SETUP_HEADROOM_MS,
  declaredBudget,
  requiredBudget,
  verdict,
} from './spawnBudget/rule.mjs'

export { DEFAULT_HOOK_TIMEOUT_MS, DEFAULT_TEST_TIMEOUT_MS, SETUP_HEADROOM_MS, requiredBudget }
export { matchingParenIndex } from './spawnBudget/parens.mjs'

const analysisContext = (src, ast, helpers, relativePath, shared) => ({
  src,
  helpers,
  // Shared bounds sit UNDER the file's own declarations, so a local const shadows
  // an imported one exactly as JS scoping does. A file that imports the class
  // bound and then overrides it for one heavy site is the expected shape of a
  // per-site exception, and if the import won there, the gate would be checking
  // arithmetic that is not the arithmetic being run.
  numbers: numericConstants(ast, importedConstants(ast, relativePath, shared)),
  objects: objectConstants(ast),
  arrays: arrayConstants(ast),
  execAliases: promisifiedExecAliases(ast),
})

// The spec's own name, which is what an exemption list must key on: a line number
// drifts the moment anyone edits the file above it, and a stale key silently stops
// matching — an exemption that quietly covers nothing is worse than none.
const specName = (src, call) => {
  const first = call.arguments[0]
  if (first?.type === 'Literal' && typeof first.value === 'string') return first.value
  if (first?.type === 'TemplateLiteral') return src.slice(first.start, first.end)
  return null
}

const bodyVerdict = (ctx, relativePath, body, label, fallbackMs) => {
  const message = verdict({
    relativePath,
    src: ctx.src,
    start: body.call.start,
    label,
    entries: functionEntries(ctx, body.fn, body.chain),
    budget: declaredBudget(ctx, body, fallbackMs),
  })
  if (message === null) return []
  const name = specName(ctx.src, body.call)
  return [{ start: body.call.start, file: relativePath, name: name ?? label, label, message }]
}

// Every test and every hook in one file whose spawn budgets cannot fit its own,
// as `{ file, name, label, message }` in source order.
//
// `shared` is optional and, when given, is `{ module, values }` — the repo-relative
// path of the one module measured bounds live in, and its exports. Omitting it is
// the pre-existing behaviour: an imported name stays unresolved and loud.
export const budgetFindings = (relativePath, src, shared = null) => {
  let ast
  try {
    ast = parseSource(src)
  } catch (error) {
    // A test file this gate cannot parse is a file it cannot check. Reading that
    // as "no offenders" is the fail-open shape the whole module exists to avoid.
    const message = `${relativePath} — could not be parsed (${error.message}), so its spawn budgets cannot be checked`
    return [{ start: 0, file: relativePath, name: null, label: 'file', message }]
  }
  const { specs, hooks, helpers } = collectStructure(ast)
  const ctx = analysisContext(src, ast, helpers, relativePath, shared)
  return [
    ...specs.flatMap((spec) => bodyVerdict(ctx, relativePath, spec, 'test', DEFAULT_TEST_TIMEOUT_MS)),
    ...hooks.flatMap((hook) => bodyVerdict(ctx, relativePath, hook, `${hook.kind} hook`, DEFAULT_HOOK_TIMEOUT_MS)),
  ].sort((a, b) => a.start - b.start)
}

export const budgetInversions = (relativePath, src, shared = null) =>
  budgetFindings(relativePath, src, shared).map(({ message }) => message)
