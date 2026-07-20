import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { budgetInversions } from '../spawnTimeoutBudget.mjs'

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
