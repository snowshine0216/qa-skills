import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  budgetFindings,
  DEFAULT_HOOK_TIMEOUT_MS,
  DEFAULT_TEST_TIMEOUT_MS,
  matchingParenIndex,
} from '../spawnTimeoutBudget.mjs'
import * as childTimeouts from '../../test-support/childTimeouts.mjs'

// Repo-wide gate for #374: no test may allow its child processes to outlive it.
// The arithmetic that decides this lives in lib/spawnTimeoutBudget.mjs and is
// unit-tested separately; this file only walks the repo and applies it.
// MEASURED, not guessed. An instrumented probe timed every `git` child these tests
// start: 901ms max IDLE and 1494ms max under SIX concurrent full-suite runs across
// 382 samples (p99 1266ms) — about 2x amplification, NOT the 13.4x a node startup
// took in the same run. 4000 is 2.7x that worst case, so it catches a WEDGED git
// and never a merely slow one. Derivation:
// docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
const GIT_TIMEOUT_MS = 4000

const REPO_ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'],
  { encoding: 'utf8', timeout: GIT_TIMEOUT_MS }).trim()

// Tracked AND untracked-but-not-ignored: a brand-new test file is invisible to
// `git ls-files` alone, so an inversion would pass unnoticed during exactly the
// window in which it is being written.
const candidateTestFiles = () => {
  const listing = (args) =>
    execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'buffer', timeout: GIT_TIMEOUT_MS })
      .toString('utf8').split('\0')
  return [...new Set([...listing(['ls-files', '-z']), ...listing(['ls-files', '-z', '--others', '--exclude-standard'])])]
    .filter(Boolean)
    .filter((p) => p.endsWith('.test.mjs'))
}

// Nine pre-existing inversions in qa-plan-orchestrator are listed here rather than
// fixed, because fixing them needs a runtime spawn count per skill (prompt 2 of
// docs/handoffs/2026-07-30-next-prompts.md). Read that file's own `_why`.
const EXEMPTIONS_PATH = 'test-support/spawnBudgetExemptions.json'
const exemptions = () => JSON.parse(readFileSync(join(REPO_ROOT, EXEMPTIONS_PATH), 'utf8')).exempt

// The gate itself performs no import and reads no second file — it is pure over
// the source text it is handed. Resolving the shared bounds module is therefore
// THIS file's job, as the I/O edge, and it is done once for the whole walk. The
// gate then resolves those names only in files that actually import them from
// this exact path.
const SHARED_BOUNDS = { module: 'test-support/childTimeouts.mjs', values: childTimeouts }

const allFindings = () =>
  candidateTestFiles().flatMap((relativePath) => {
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
    return budgetFindings(relativePath, src, SHARED_BOUNDS)
  })

const isExempt = (exempt, { file, name }) => (exempt[file] ?? []).includes(name)

describe('spawn timeout budgets fit inside their test budgets (#374)', () => {
  it('finds no unexempted test whose summed spawn timeouts exceed its own vitest budget', () => {
    const exempt = exemptions()
    const offenders = allFindings()
      .filter((finding) => !isExempt(exempt, finding))
      .map(({ message }) => message)

    expect(
      offenders,
      'These tests cannot survive their own worst case — the spawns they start are ' +
        'allowed to run longer than the test is allowed to live, so they fail under ' +
        'load regardless of correctness. Lower the spawn timeouts so the sum fits, or ' +
        `raise that test's budget past the sum plus its setup headroom:\n${offenders.join('\n')}`,
    ).toEqual([])
  })

  // Without this, the exemption list is a one-way ratchet that silently widens:
  // rename a test or fix its budget and the entry stops matching anything, while
  // still reading like a live waiver to everyone who opens the file.
  it('carries no exemption that has stopped matching a real finding', () => {
    const found = new Set(allFindings().map(({ file, name }) => `${file}::${name}`))
    const stale = Object.entries(exemptions()).flatMap(([file, names]) =>
      names.filter((name) => !found.has(`${file}::${name}`)).map((name) => `${file} :: ${name}`),
    )

    expect(
      stale,
      `${EXEMPTIONS_PATH} waives tests that no longer have a budget finding. Either the ` +
        'test was renamed (update the key) or its arithmetic was fixed (delete the ' +
        `entry — that is the ratchet closing):\n${stale.join('\n')}`,
    ).toEqual([])
  })
})

// The gate's two default budgets are COPIES of vitest's config values. Every
// finding in this file is computed against them, so a drift does not fail loudly
// — it silently miscalculates every undeclared budget in the repo, in whichever
// direction the config moved. MAX_ATTEMPTS avoids this by being imported; these
// two cannot be (a vitest config is not a module this gate may load), so they are
// pinned here instead.
//
// All three configs must also agree with each other: the gate applies ONE default
// to every file it walks, and `npx vitest run skills/qa-plan-orchestrator` uses a
// different config from the root run.
const VITEST_CONFIGS = [
  'vitest.config.js',
  'skills/qa-plan-orchestrator/vitest.config.js',
  'skills/qa-plan-gap-miner/vitest.config.js',
]

const declaredTimeouts = (relativePath) => {
  const src = readFileSync(join(REPO_ROOT, relativePath), 'utf8')
  const read = (key) => Number(src.match(new RegExp(`\\b${key}:\\s*(\\d+)`))?.[1])
  return { file: relativePath, testTimeout: read('testTimeout'), hookTimeout: read('hookTimeout') }
}

describe("spawnTimeoutBudget's default budgets match the vitest configs they mirror", () => {
  it('every vitest config declares the defaults the gate computes against', () => {
    const expected = { testTimeout: DEFAULT_TEST_TIMEOUT_MS, hookTimeout: DEFAULT_HOOK_TIMEOUT_MS }
    const actual = VITEST_CONFIGS.map(declaredTimeouts)

    expect(
      actual,
      'lib/spawnBudget/rule.mjs computes every undeclared budget from these numbers. ' +
        'If a config moved, move the constant with it (and re-run the gate — the whole ' +
        `repo's headroom arithmetic shifts):\n${JSON.stringify(actual, null, 2)}`,
    ).toEqual(VITEST_CONFIGS.map((file) => ({ file, ...expected })))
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

// Full source span of one named `it(...)` call, matched by exact test name.
// Paren-matching (ignoring parens inside strings) is shared with the module
// under test — see lib/spawnTimeoutBudget.mjs's `matchingParenIndex`.
const namedTestBody = (src, name) => {
  const markerIndex = src.indexOf(`it('${name}'`)
  if (markerIndex === -1) return undefined
  const openParenIndex = src.indexOf('(', markerIndex)
  const closeParenIndex = matchingParenIndex(src, openParenIndex)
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
