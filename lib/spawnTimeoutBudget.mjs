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
// Parens inside string literals must NOT count. `spawnSync('bash', ['-c', 'echo )'], …)`
// would otherwise close the argument span early, hiding every option after it —
// a fail-OPEN, which for a gate is the worst direction to be wrong in.
//
// Exported: lib/tests/spawn-timeout-budget.test.mjs's #374 follow-up guard needs
// the same bracket-depth/quote-tracking state machine to find its own test body.
// Sharing this implementation is the fix for a prior duplication finding — do not
// re-fork a local copy in that file.
export const matchingParenIndex = (src, open) => {
  let depth = 0
  let quote = null
  for (let i = open; i < src.length; i += 1) {
    const c = src[i]
    if (quote) {
      if (c === '\\') i += 1
      else if (c === quote) quote = null
      continue
    }
    if (c === "'" || c === '"' || c === '`') {
      quote = c
      continue
    }
    if (c === '(') depth += 1
    else if (c === ')') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

// Character offsets that are NOT executable code — string/template literals and
// comments.
//
// Both directions matter. Code quoted inside a literal is DATA, not code — most
// obviously in this gate's own unit tests, whose fixtures are deliberately-inverted
// `it(...)` snippets in template literals. And a spawn call sitting in a COMMENT is
// not a spawn at all. Counting either produces findings a reader cannot act on, and
// a gate that cries wolf gets ignored — a slower way of failing open.
const stringMask = (src) => {
  const mask = new Uint8Array(src.length)
  let quote = null
  let comment = null // 'line' | 'block'
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i]
    if (comment) {
      mask[i] = 1
      if (comment === 'line' && c === '\n') comment = null
      else if (comment === 'block' && c === '*' && src[i + 1] === '/') {
        mask[i + 1] = 1
        i += 1
        comment = null
      }
      continue
    }
    if (quote) {
      mask[i] = 1
      if (c === '\\') {
        if (i + 1 < src.length) mask[i + 1] = 1
        i += 1
      } else if (c === quote) quote = null
      continue
    }
    if (c === '/' && (src[i + 1] === '/' || src[i + 1] === '*')) {
      comment = src[i + 1] === '/' ? 'line' : 'block'
      mask[i] = 1
      mask[i + 1] = 1
      i += 1
      continue
    }
    if (c === "'" || c === '"' || c === '`') {
      quote = c
      mask[i] = 1
    }
  }
  return mask
}

// Every `it(...)` / `test(...)` call span, including modifiers like `it.each`.
const testBlocks = (src) => {
  const blocks = []
  const inString = stringMask(src)
  const re = /\b(?:it|test)\s*(?:\.\w+)*\s*\(/g
  let match
  while ((match = re.exec(src))) {
    if (inString[match.index]) continue
    const close = matchingParenIndex(src, re.lastIndex - 1)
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
  // Same reason testBlocks masks strings: a REAL test may quote a fixture that
  // contains a spawn call. Counting those inflates the sum with code that never
  // runs, which is a false positive in the one place it must not happen.
  const inString = stringMask(body)
  for (const call of SPAWN_CALLS) {
    const re = new RegExp(`\\b${call}\\s*\\(`, 'g')
    let match
    while ((match = re.exec(body))) {
      if (inString[match.index]) continue
      const close = matchingParenIndex(body, re.lastIndex - 1)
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
