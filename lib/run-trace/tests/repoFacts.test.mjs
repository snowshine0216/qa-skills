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

beforeAll(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'run-trace-facts-')))
  repo = join(sandbox, 'repo')
  mkdirSync(repo)
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo })
  writeFileSync(join(repo, 'VERSION'), '0.15.52.1\n')
  execFileSync('git', ['add', '-A'], { cwd: repo })
  execFileSync('git', ['commit', '-qm', 'init'], { cwd: repo })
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

  it('drops a flag VALUE — it can carry a token or a customer identifier', () => {
    expect(collectFlags(['BCIN-8194', '--confluence-url', 'https://x/pages/123?token=abc', '--dry-run']))
      .toEqual(['--dry-run'])
  })

  it('drops a --feature-type declaration and its value', () => {
    expect(collectFlags(['BCIN-8194', '--feature-type', 'parity of Report Editor', '--no-xf-audit']))
      .toEqual(['--no-xf-audit'])
  })

  it('ignores positional arguments', () => {
    expect(collectFlags(['BCIN-8194'])).toEqual([])
    expect(collectFlags([])).toEqual([])
  })
})
