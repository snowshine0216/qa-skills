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
// The rule: sum(spawn timeouts in a test) <= that test's vitest budget.
//
// No I/O here: callers supply the source text.
//
// KNOWN LIMITS (deliberate, and named because a gate that overstates its reach is
// worse than one that admits it). This is a FLOOR, not a proof of absence:
//   1. Only spawns written lexically inside an `it(...)` body count. A test calling
//      a module-level helper that spawns — a common shape in this repo — is not
//      credited.
//   2. An options object hoisted to a variable (`spawnSync(cmd, args, OPTS)`) is
//      not followed, so its timeout is invisible.
//   3. `it.each` TAGGED-TEMPLATE tables (`it.each\`...\``) are not matched; the
//      call form (`it.each([...])(...)`) is.
//   4. A spawn with NO `timeout` at all is unbounded, which this gate does not
//      model — it only checks declared budgets against each other.
// Each is a false NEGATIVE (a miss), never a false positive. Tracked in TODOS.md.

import { MAX_ATTEMPTS } from '../test-support/spawnResilient.mjs'
import { tokenizer, tokTypes } from 'acorn'

export const DEFAULT_TEST_TIMEOUT_MS = 30000

// Spawn helpers and how many times one call may actually run the child. Anything
// that RETRIES multiplies the worst case, so the budget must be sized against
// attempts x timeout — otherwise adding a retry silently reintroduces the very
// inversion this module exists to catch. MAX_ATTEMPTS is IMPORTED, not copied:
// a literal kept in sync by comment would silently under-count every budget the
// day someone raises the retry cap.
const SPAWN_CALL_ATTEMPTS = {
  spawnSync: 1,
  execFileSync: 1,
  execSync: 1,
  spawn: 1,
  spawnResilient: MAX_ATTEMPTS,
}
const SPAWN_CALLS = Object.keys(SPAWN_CALL_ATTEMPTS)

// JS integer literals may carry `_` separators (`10_000`). Treating those as
// unparseable would blind the gate to a large, entirely conventional slice of the
// repo, so normalise before Number().
const INT_LITERAL = String.raw`\d[\d_]*`
const toInt = (raw) => Number(String(raw).replace(/_/g, ''))
const isIntLiteral = (raw) => new RegExp(`^${INT_LITERAL}$`).test(raw)

const resolveInt = (raw, constants, fallback) => {
  if (raw === undefined) return fallback
  if (isIntLiteral(raw)) return toInt(raw)
  return constants[raw] ?? fallback
}

// Index of the ')' closing the '(' at `open`, or -1 if unbalanced.
//
// Parens inside string literals or comments must NOT count. Quoted parens can
// close an argument span early, while quotes inside comments can make the span
// swallow later tests. Either direction corrupts the gate's findings.
//
// Exported: lib/tests/spawn-timeout-budget.test.mjs's #374 follow-up guard needs
// the same bracket-depth/tokenization to find its own test body.
// Sharing this implementation is the fix for a prior duplication finding — do not
// re-fork a local copy in that file.
// Acorn omits comments and keeps strings, templates, and regex literals atomic,
// so only executable-code parens reach the depth counter.
const parenTokens = (src) => [...tokenizer(src, { ecmaVersion: 'latest', sourceType: 'module' })]

const matchingParenIndexFromTokens = (tokens, open) => {
  let low = 0
  let high = tokens.length
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (tokens[mid].start < open) low = mid + 1
    else high = mid
  }
  if (tokens[low]?.start !== open || tokens[low].type !== tokTypes.parenL) return -1
  let depth = 0
  for (let i = low; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (token.type === tokTypes.parenL) depth += 1
    else if (token.type === tokTypes.parenR) {
      depth -= 1
      if (depth === 0) return token.start
    }
  }
  return -1
}

export const matchingParenIndex = (src, open) => matchingParenIndexFromTokens(parenTokens(src), open)

const tokenStarts = (tokens) => new Set(tokens.map(({ start }) => start))

// Every `it(...)` / `test(...)` call span, including modifiers like `it.each`.
const testBlocks = (src) => {
  const blocks = []
  const tokens = parenTokens(src)
  const executableStarts = tokenStarts(tokens)
  const re = /\b(?:it|test)\s*(?:\.\w+)*\s*\(/g
  let match
  while ((match = re.exec(src))) {
    if (!executableStarts.has(match.index)) continue
    const close = matchingParenIndexFromTokens(tokens, re.lastIndex - 1)
    if (close === -1) continue
    blocks.push({ start: match.index, body: src.slice(match.index, close + 1) })
  }
  return blocks
}

// Module-level numeric constants, so a test may hoist its spawn budget to a named
// `const SPAWN_TIMEOUT_MS = 10000` without going invisible to the gate.
const numericConstants = (src) =>
  Object.fromEntries(
    [...src.matchAll(new RegExp(String.raw`\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*(${INT_LITERAL})\s*$`, 'gm'))].map(
      (m) => [m[1], toInt(m[2])],
    ),
  )

// Spawn timeouts declared inside a spawn-family call's argument list only, so an
// unrelated `timeout:` elsewhere in the test cannot inflate the sum. Accepts a
// numeric literal or a module-level numeric constant; anything else (a computed
// expression) is reported so the gate fails loud rather than silently skipping.
const spawnTimeouts = (body, constants) => {
  const found = []
  const tokens = parenTokens(body)
  const executableStarts = tokenStarts(tokens)
  for (const call of SPAWN_CALLS) {
    const re = new RegExp(`\\b${call}\\s*\\(`, 'g')
    let match
    while ((match = re.exec(body))) {
      if (!executableStarts.has(match.index)) continue
      const close = matchingParenIndexFromTokens(tokens, re.lastIndex - 1)
      if (close === -1) continue
      const args = body.slice(match.index, close + 1)
      const attempts = SPAWN_CALL_ATTEMPTS[call]
      // Capture the WHOLE expression up to the next `,` or `}`, not just its first
      // identifier. `timeout: BASE * 4` previously matched `BASE` alone and silently
      // counted a quarter of the real budget; now it is reported as uncheckable.
      // The shorthand arm catches `{ timeout }`, which has no colon at all and was
      // invisible entirely.
      for (const t of args.matchAll(/\btimeout\s*(?::\s*([^,}]+)|(?=[,}]))/g)) {
        const raw = (t[1] ?? '').trim()
        if (raw === '') {
          found.push({ unresolved: 'timeout (shorthand property)' })
          continue
        }
        const value = isIntLiteral(raw) ? toInt(raw) : constants[raw]
        found.push(value === undefined ? { unresolved: raw } : { ms: value * attempts, attempts })
      }
    }
  }
  return found
}

// An explicit per-test budget. vitest accepts BOTH forms, and reading only one of
// them makes the gate cry wolf on the other:
//   it('name', fn, 120000)                  -- trailing argument
//   it('name', { timeout: 120000 }, fn)     -- options object
const declaredBudget = (body, constants) => {
  const options = body.match(
    /^(?:it|test)\s*(?:\.\w+)*\s*\(\s*(?:`[^`]*`|'[^']*'|"[^"]*")\s*,\s*\{([^{}]*)\}/,
  )
  const fromOptions = options?.[1].match(/\btimeout:\s*([\w$]+)/)?.[1]
  if (fromOptions !== undefined) return resolveInt(fromOptions, constants, DEFAULT_TEST_TIMEOUT_MS)
  return resolveInt(body.match(/\}\s*,\s*([\w$]+)\s*\)\s*$/)?.[1], constants, DEFAULT_TEST_TIMEOUT_MS)
}

const lineOf = (src, index) => src.slice(0, index).split('\n').length

// Every test in one file whose spawn budgets cannot fit its own budget.
export const budgetInversions = (relativePath, src) => {
  const constants = numericConstants(src)
  return testBlocks(src).flatMap(({ start, body }) => {
    const timeouts = spawnTimeouts(body, constants)
    if (timeouts.length === 0) return []
    const where = `${relativePath}:${lineOf(src, start)}`
    const unresolved = timeouts.filter((t) => t.unresolved)
    if (unresolved.length > 0) {
      return [
        `${where} — spawn timeout(s) ${unresolved.map((u) => `\`${u.unresolved}\``).join(', ')} ` +
          'are not a numeric literal or module-level numeric const, so this budget cannot be checked',
      ]
    }
    const total = timeouts.reduce((sum, t) => sum + t.ms, 0)
    const budget = declaredBudget(body, constants)
    if (total <= budget) return []
    return [`${where} — ${timeouts.length} spawn(s) totalling ${total}ms against a ${budget}ms test budget`]
  })
}
