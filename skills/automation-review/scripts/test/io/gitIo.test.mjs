// Integration test at the git boundary: a real temp repository (mkdtempSync + git init),
// plus a bare "origin" holding a commit the clone does not have yet.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createGitIo } from '../../lib/io/gitIo.mjs'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).trim()

const commitFile = (repo, path, text, message) => {
  mkdirSync(join(repo, path, '..'), { recursive: true })
  writeFileSync(join(repo, path), text)
  git(repo, 'add', '-A')
  git(repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', message)
  return git(repo, 'rev-parse', 'HEAD')
}

let root, upstream, clone, first, second, third

// 11 bounded git calls (SMALL_BINARY_TIMEOUT_MS each) plus setup headroom (spawn-timeout-budget gate).
const SETUP_BUDGET_MS = 60000

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'gitio-'))
  upstream = join(root, 'upstream')
  mkdirSync(upstream)
  git(upstream, 'init', '-q', '-b', 'm2021')
  first = commitFile(upstream, 'tests/wdio/specs/a.spec.js', 'it("[TC1] a", () => {})\n', 'one')
  second = commitFile(upstream, 'tests/wdio/constants/report.js', 'export const x = 1\n', 'two')
  clone = join(root, 'clone')
  git(root, 'clone', '-q', '--branch', 'm2021', upstream, clone)
  third = commitFile(upstream, 'tests/wdio/specs/a.spec.js', 'it("[TC1] a2", () => {})\n', 'three')
}, SETUP_BUDGET_MS)

afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('createGitIo (temp repo)', () => {
  it('hasCommit: true for a commit in the clone, false for an unknown sha', async () => {
    const io = createGitIo({ repoPath: clone })
    expect(await io.hasCommit(first)).toBe(true)
    expect(await io.hasCommit('0123456789abcdef0123456789abcdef01234567')).toBe(false)
  })

  it('show: the file at that commit, null when the path is not there', async () => {
    const io = createGitIo({ repoPath: clone })
    expect(await io.show(first, 'tests/wdio/specs/a.spec.js')).toBe('it("[TC1] a", () => {})\n')
    expect(await io.show(first, 'tests/wdio/constants/report.js')).toBeNull()
  })

  it('fetchBranch makes a missing commit available and runs at most once per io', async () => {
    const calls = []
    const io = createGitIo({ repoPath: clone, onCall: (args) => calls.push(args[0]) })
    expect(await io.hasCommit(third)).toBe(false)
    expect((await io.fetchBranch('m2021')).ok).toBe(true)
    expect(await io.hasCommit(third)).toBe(true)
    expect((await io.fetchBranch('m2021')).ok).toBe(true)
    expect(calls.filter((c) => c === 'fetch')).toHaveLength(1)
    expect(await io.show(third, 'tests/wdio/specs/a.spec.js')).toBe('it("[TC1] a2", () => {})\n')
  })

  it('never checks out: the working tree and HEAD are unchanged after use', async () => {
    const head = git(clone, 'rev-parse', 'HEAD')
    const io = createGitIo({ repoPath: clone })
    await io.show(third, 'tests/wdio/specs/a.spec.js')
    expect(git(clone, 'rev-parse', 'HEAD')).toBe(head)
    expect(git(clone, 'status', '--porcelain')).toBe('')
  })

  it('logPaths: paths changed between two commits, limited to the given paths', async () => {
    const io = createGitIo({ repoPath: upstream })
    expect(await io.logPaths(first, third, ['tests/wdio/specs'])).toEqual(['tests/wdio/specs/a.spec.js'])
    expect(await io.logPaths(first, second, ['tests/wdio/specs'])).toEqual([])
  })

  it('rejects unsafe arguments without running git', async () => {
    const calls = []
    const io = createGitIo({ repoPath: clone, onCall: (args) => calls.push(args) })
    expect(await io.hasCommit('--all')).toBe(false)
    expect(await io.show(first, '../outside.txt')).toBeNull()
    expect(await io.show(first, '/etc/passwd')).toBeNull()
    expect((await io.fetchBranch('--upload-pack=x')).ok).toBe(false)
    expect(await io.logPaths(first, 'not-a-sha', ['tests/wdio/specs'])).toBeNull()
    expect(await io.logPaths(first, third, ['../outside'])).toBeNull()
    expect(calls).toEqual([])
  })

  it('a failed fetch reports ok: false with a reason (no throw)', async () => {
    const io = createGitIo({ repoPath: join(root, 'missing-repo') })
    const out = await io.fetchBranch('m2021')
    expect(out.ok).toBe(false)
    expect(out.error).toMatch(/git fetch failed/)
  })
})
