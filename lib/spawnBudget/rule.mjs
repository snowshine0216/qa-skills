// The rule, and the two budgets it is applied against.
//
// `sum(spawn budgets) <= test budget` was the original rule and it is too weak.
// Every test in `runStageDispatchPreflight.test.mjs` makes one spawn at
// `1 x MAX_ATTEMPTS x 15000 = 30000` against the 30000 default: compliant by that
// inequality, and left with ZERO milliseconds for its own setup, which writes
// several fixture files before the spawn starts. Two of the four failed at
// 30006ms under 6x load.

import { lineOf } from './ast.mjs'
import { numericValue, objectProperty } from './values.mjs'

// vitest's own defaults (vitest.config.js). Hooks are timed SEPARATELY from test
// bodies, so a `beforeEach` spawn is charged to hookTimeout and never to the
// tests it runs before — summing the two would invent inversions vitest does not
// have.
// These MIRROR vitest.config.js. A drift silently miscalculates every budget in
// the repo, so lib/tests/spawn-timeout-budget.test.mjs reads all three configs
// and fails if any disagrees with these numbers.
export const DEFAULT_TEST_TIMEOUT_MS = 35000
export const DEFAULT_HOOK_TIMEOUT_MS = 30000

// Flat, not a multiplier. Setup cost does not scale with spawn count — a 7-spawn
// test does not write 7x the fixture files — so a margin is the right shape.
// 5000 is the measured p90 duration of a child under 3x load (4.91s), i.e. one
// slow child's worth of slack for the test's own non-spawn work.
export const SETUP_HEADROOM_MS = 5000

export const requiredBudget = (total) => total + SETUP_HEADROOM_MS

const timeoutProperty = (ctx, object) => {
  const property = objectProperty(object, 'timeout')
  if (!property) return undefined
  if (property.shorthand) return { unresolved: '{ timeout } shorthand' }
  return numericValue(ctx.src, property.value, ctx.numbers)
}

const trailingArgument = (call, fn) => call.arguments[call.arguments.indexOf(fn) + 1]

// vitest accepts BOTH forms, and reading only one makes the gate cry wolf on the
// other:
//   it('name', fn, 120000)                  -- trailing argument
//   it('name', { timeout: 120000 }, fn)     -- options object
// An unresolvable budget is REPORTED. The old module defaulted it to 30000, which
// reads a 120000ms budget as 30000ms and is wrong in the direction that lies.
export const declaredBudget = (ctx, { call, fn }, fallbackMs) => {
  const options = call.arguments.find((argument) => argument.type === 'ObjectExpression')
  const fromOptions = options ? timeoutProperty(ctx, options) : undefined
  if (fromOptions !== undefined) return fromOptions
  const trailing = trailingArgument(call, fn)
  return trailing ? numericValue(ctx.src, trailing, ctx.numbers) : { ms: fallbackMs }
}

const sum = (entries, key) => entries.reduce((total, entry) => total + entry[key], 0)

// One body's verdict: null when sound, a line when not.
export const verdict = ({ relativePath, src, start, label, entries, budget }) => {
  if (entries.length === 0) return null
  const where = `${relativePath}:${lineOf(src, start)}`
  const reasons = [
    ...entries.filter((entry) => entry.unresolved).map((entry) => entry.unresolved),
    ...(budget.unresolved ? [`the declared ${label} budget \`${budget.unresolved}\` is not a numeric literal or const`] : []),
  ]
  if (reasons.length > 0) return `${where} — this ${label} budget cannot be checked: ${reasons.join('; ')}`
  const total = sum(entries, 'ms')
  const required = requiredBudget(total)
  if (required <= budget.ms) return null
  return (
    `${where} — ${sum(entries, 'spawns')} spawn(s) totalling ${total}ms against a ` +
    `${budget.ms}ms ${label} budget (needs >= ${required}ms)`
  )
}
