// Repository fact readers — I/O boundary against real temp state.
// Every reader must be TOTAL: a missing VERSION or an absent git degrades
// provenance to null, it never fails the run.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readVersion, readGitSha, collectFlags } from '../repoFacts.mjs'

let sandbox
let repo

// MEASURED, not guessed. An instrumented probe timed every `git` child these tests
// start: 901ms max IDLE and 1494ms max under SIX concurrent full-suite runs across
// 382 samples (p99 1266ms) — about 2x amplification, NOT the 13.4x a node startup
// took in the same run. 4000 is 2.7x that worst case, so it catches a WEDGED git
// and never a merely slow one. Derivation:
// docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
const GIT_TIMEOUT_MS = 4000

beforeAll(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'run-trace-facts-')))
  repo = join(sandbox, 'repo')
  mkdirSync(repo)
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo, timeout: GIT_TIMEOUT_MS })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo, timeout: GIT_TIMEOUT_MS })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo, timeout: GIT_TIMEOUT_MS })
  writeFileSync(join(repo, 'VERSION'), '0.15.52.1\n')
  execFileSync('git', ['add', '-A'], { cwd: repo, timeout: GIT_TIMEOUT_MS })
  execFileSync('git', ['commit', '-qm', 'init'], { cwd: repo, timeout: GIT_TIMEOUT_MS })
})

afterAll(() => {
  rmSync(sandbox, { recursive: true, force: true })
})

describe('readVersion', () => {
  it('reads and trims the root VERSION file', () => {
    expect(readVersion(repo)).toBe('0.15.52.1')
  })

  it('returns empty rather than throwing when VERSION is absent', () => {
    expect(readVersion(sandbox)).toBe('')
  })
})

describe('readGitSha', () => {
  it('reads the full HEAD sha', () => {
    expect(readGitSha(repo)).toMatch(/^[0-9a-f]{40}$/)
  })

  it('returns empty rather than throwing outside a repository', () => {
    expect(readGitSha(sandbox)).toBe('')
  })
})

describe('collectFlags', () => {
  it('records the value-less switches an operator passed', () => {
    expect(collectFlags(['BCIN-8194', '--dry-run', '--resume'])).toEqual(['--dry-run', '--resume'])
  })

  // The VALUE is dropped (it can carry a token or a customer identifier) but the
  // flag NAME is kept. Dropping both is how the 2026-07-27 pilot recorded
  // `flags: []` for a run invoked with --feature-type — the one flag whose
  // presence most changes how the run should be read.
  it('records a value-bearing flag by NAME while dropping its value', () => {
    expect(collectFlags(['BCIN-8194', '--confluence-url', 'https://x/pages/123?token=abc', '--dry-run']))
      .toEqual(['--confluence-url', '--dry-run'])
  })

  it('records a --feature-type declaration without its value', () => {
    expect(collectFlags(['BCIN-8194', '--feature-type', 'parity of Report Editor', '--no-xf-audit']))
      .toEqual(['--feature-type', '--no-xf-audit'])
  })

  it('never lets a flag value through, even one that looks like a flag', () => {
    expect(collectFlags(['--confluence-url', '--not-a-flag-really', '--dry-run']))
      .toEqual(['--confluence-url', '--dry-run'])
  })

  it('redacts the execution-gate assignment path while retaining its flag name', () => {
    expect(collectFlags(['BCIN-8194', '--execution-gate-assignments-file', '--private-path', '--resume']))
      .toEqual(['--execution-gate-assignments-file', '--resume'])
  })

  it('records the reuse and design switches the backtest depends on', () => {
    expect(collectFlags(['BCIN-8194', '--reuse-evidence-from', 'latest', '--no-design']))
      .toEqual(['--reuse-evidence-from', '--no-design'])
  })

  it('ignores positional arguments', () => {
    expect(collectFlags(['BCIN-8194'])).toEqual([])
    expect(collectFlags([])).toEqual([])
  })
})
