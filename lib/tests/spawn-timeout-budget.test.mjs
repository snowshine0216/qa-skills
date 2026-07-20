import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { budgetInversions, DEFAULT_TEST_TIMEOUT_MS } from '../spawnTimeoutBudget.mjs'

// Repo-wide gate for #374: no test may allow its child processes to outlive it.
// The arithmetic that decides this lives in lib/spawnTimeoutBudget.mjs and is
// unit-tested separately; this file only walks the repo and applies it.
const REPO_ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()

// Tracked AND untracked-but-not-ignored: a brand-new test file is invisible to
// `git ls-files` alone, so an inversion would pass unnoticed during exactly the
// window in which it is being written.
const candidateTestFiles = () => {
  const listing = (args) =>
    execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'buffer' }).toString('utf8').split('\0')
  return [...new Set([...listing(['ls-files', '-z']), ...listing(['ls-files', '-z', '--others', '--exclude-standard'])])]
    .filter(Boolean)
    .filter((p) => p.endsWith('.test.mjs'))
}

describe('spawn timeout budgets fit inside their test budgets (#374)', () => {
  it('finds no test whose summed spawn timeouts exceed its own vitest budget', () => {
    const offenders = candidateTestFiles().flatMap((relativePath) => {
      let src
      try {
        src = readFileSync(join(REPO_ROOT, relativePath), 'utf8')
      } catch (error) {
        // A missing file is deleted-but-still-indexed — not this gate's concern.
        // Anything else (EACCES, EMFILE — the fd-exhaustion conditions #374 is
        // ABOUT) must not degrade into "no offenders", which reads as a pass.
        if (error.code === 'ENOENT') return []
        throw error
      }
      return budgetInversions(relativePath, src)
    })

    expect(
      offenders,
      'These tests cannot survive their own worst case — the spawns they start are ' +
        'allowed to run longer than the test is allowed to live, so they fail under ' +
        'load regardless of correctness. Lower the spawn timeouts so the sum fits, or ' +
        `raise that test's budget past the sum:\n${offenders.join('\n')}`,
    ).toEqual([])
  })
})

// #374 follow-up: skills/strategy-knowledge/scripts/test/run-sh.test.mjs spawns
// through a MODULE-LEVEL `run()` helper rather than calling spawnSync directly
// inside an `it(...)` body, so budgetInversions() above cannot see it (KNOWN
// LIMITS #1 in ../spawnTimeoutBudget.mjs). Generalising the shared parser to
// follow arbitrary module-level helpers is deferred as a separate P2 item, so
// this is a narrow, repository-specific check of exactly that one file and
// exactly that one helper shape — it does not attempt to generalise.
const RUN_SH_TEST_RELATIVE_PATH = 'skills/strategy-knowledge/scripts/test/run-sh.test.mjs'
const RUN_SH_IDEMPOTENCY_TEST_NAME = 'is safe to re-run (skips existing files)'

// The `timeout:` spawnSync receives inside the module-level `run()` helper.
// Restricting the search to the source BEFORE the first `describe(` keeps this
// from ever matching a per-test override written inside a test body.
const moduleLevelRunHelperTimeoutMs = (src) => {
  const describeIndex = src.indexOf('describe(')
  const moduleLevelSrc = describeIndex === -1 ? src : src.slice(0, describeIndex)
  const match = moduleLevelSrc.match(/\brun\s*\([^)]*\)\s*\{[\s\S]*?timeout:\s*(\d[\d_]*)/)
  return match ? Number(match[1].replace(/_/g, '')) : undefined
}

// Index of the ')' closing the '(' at `open`, ignoring parens inside strings.
const closingParenIndex = (src, open) => {
  let depth = 0
  let quote = null
  for (let i = open; i < src.length; i += 1) {
    const c = src[i]
    if (quote) {
      if (c === '\\') i += 1
      else if (c === quote) quote = null
      continue
    }
    if (c === "'" || c === '"' || c === '`') quote = c
    else if (c === '(') depth += 1
    else if (c === ')') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

// Full source span of one named `it(...)` call, matched by exact test name.
const namedTestBody = (src, name) => {
  const markerIndex = src.indexOf(`it('${name}'`)
  if (markerIndex === -1) return undefined
  const openParenIndex = src.indexOf('(', markerIndex)
  const closeParenIndex = closingParenIndex(src, openParenIndex)
  return closeParenIndex === -1 ? undefined : src.slice(openParenIndex, closeParenIndex + 1)
}

const runCallCount = (body) => (body.match(/\brun\(/g) ?? []).length

// A test that has TWO budgets — its own vitest timeout, and the timeouts its
// spawns declare — cannot survive its own worst case once the spawn side sums
// past the test side. This is exactly the #374 shape: the module-level run()
// helper carries a 30s spawnSync timeout, and the idempotency test calls it
// twice, for a 60s worst case inside a 30s default test budget.
const runShIdempotencyBudgetViolations = (relativePath, src) => {
  const helperTimeoutMs = moduleLevelRunHelperTimeoutMs(src)
  const body = namedTestBody(src, RUN_SH_IDEMPOTENCY_TEST_NAME)
  if (helperTimeoutMs === undefined || body === undefined) {
    return [{ file: relativePath, unresolved: 'could not locate the run() helper timeout or the idempotency test body' }]
  }
  const sequentialSpawnBudgetMs = helperTimeoutMs * runCallCount(body)
  const testTimeoutMs = DEFAULT_TEST_TIMEOUT_MS
  return sequentialSpawnBudgetMs <= testTimeoutMs ? [] : [{ file: relativePath, testTimeoutMs, sequentialSpawnBudgetMs }]
}

describe('strategy-knowledge run.sh idempotency test fits its nested spawn budget (#374)', () => {
  it('does not let the module-level run() helper double past the default test timeout', () => {
    const src = readFileSync(join(REPO_ROOT, RUN_SH_TEST_RELATIVE_PATH), 'utf8')
    const violations = runShIdempotencyBudgetViolations(RUN_SH_TEST_RELATIVE_PATH, src)

    expect(
      violations,
      `The "${RUN_SH_IDEMPOTENCY_TEST_NAME}" test calls the module-level run() helper twice; ` +
        "that helper's timeout times two must not exceed the default vitest test budget, or the " +
        `test cannot survive its own worst case:\n${JSON.stringify(violations, null, 2)}`,
    ).toEqual([])
  })
})
