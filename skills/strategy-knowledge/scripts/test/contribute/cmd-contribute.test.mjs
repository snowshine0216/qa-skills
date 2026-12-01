import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, symlinkSync, readdirSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLI = resolve(__dirname, '../../lib/contribute/cmd-contribute.mjs')

let work, upstream, main, bin, ghLog
const git = (cwd, ...args) => {
  const r = spawnSync('git', ['-c', 'user.name=Tester', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS })
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout.trim()
}
const put = (rel, body) => {
  mkdirSync(dirname(join(main, rel)), { recursive: true })
  writeFileSync(join(main, rel), body)
}
const run = (...args) =>
  spawnSync(process.execPath, [CLI, ...args], {
    timeout: NODE_TIMEOUT_MS * 2,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      QA_SKILLS_MAIN_ROOT: main,
      GIT_AUTHOR_NAME: 'Tester', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 't@t',
      FAKE_GH_LOG: ghLog,
    },
  })

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'qa-contrib-'))
  upstream = join(work, 'upstream.git')
  main = join(work, 'main')
  bin = join(work, 'bin')
  ghLog = join(work, 'gh.log')
  mkdirSync(bin)
  writeFileSync(join(bin, 'gh'),
    '#!/usr/bin/env bash\necho "$@" >> "$FAKE_GH_LOG"\necho "https://github.com/o/r/pull/42"\n', { mode: 0o755 })
  git(work, 'init', '-q', '--bare', '-b', 'main', upstream)
  git(work, 'clone', '-q', upstream, main)
  put('knowledge/domain/seed.md', 'seed')
  put('skills/strategy-knowledge/config/knowledge-contribute.json', JSON.stringify({ reviewers: ['owner1'] }))
  git(main, 'add', '.')
  git(main, 'commit', '-qm', 'seed')
  git(main, 'push', '-q', 'origin', 'main')
})
afterEach(() => rmSync(work, { recursive: true, force: true }))

describe('strategy-knowledge contribute', () => {
  it('TC-01: nothing pending → exit 0, no gh call', () => {
    const r = run()
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/nothing to contribute/i)
    expect(existsSync(ghLog)).toBe(false)
  }, 60000)

  it('TC-02: a secret refuses with exit 1, names the file, pushes nothing', () => {
    put('knowledge/operational/leak.md', 'token ghp_abcdefghijklmnopqrstuvwxyz123456')
    const r = run()
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('knowledge/operational/leak.md')
    expect(git(upstream, 'branch', '--list', 'knowledge/*')).toBe('')
    expect(existsSync(ghLog)).toBe(false)
  }, 60000)

  it('TC-03: --dry-run lists files and the reviewer, writes nothing', () => {
    put('knowledge/operational/new.md', 'clean article')
    const r = run('--dry-run')
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('knowledge/operational/new.md')
    expect(r.stdout).toContain('owner1')
    expect(git(upstream, 'branch', '--list', 'knowledge/*')).toBe('')
  }, 60000)

  it('TC-04: pushes a knowledge/ branch with only knowledge files, opens a PR with the reviewer, leaves the checkout untouched', () => {
    put('knowledge/operational/new.md', 'clean article')
    put('knowledge/domain/seed.md', 'seed v2')
    put('README.md', 'unrelated local edit')
    const before = git(main, 'status', '--porcelain')
    const head = git(main, 'rev-parse', '--abbrev-ref', 'HEAD')
    const r = run()
    expect(r.status, r.stderr).toBe(0)
    expect(r.stdout).toContain('https://github.com/o/r/pull/42')

    const branch = git(upstream, 'branch', '--list', 'knowledge/*').replace(/^[* ]+/, '')
    expect(branch).toMatch(/^knowledge\/tester-\d{8}-\d{4}$/)
    const changed = git(upstream, 'diff', '--name-only', 'main', branch).split('\n').sort()
    expect(changed).toEqual(['knowledge/domain/seed.md', 'knowledge/operational/new.md'])
    expect(git(upstream, 'show', `${branch}:knowledge/domain/seed.md`)).toBe('seed v2')

    const gh = readFileSync(ghLog, 'utf8')
    expect(gh).toMatch(/pr create/)
    expect(gh).toContain('--reviewer owner1')
    expect(gh).toContain(`--head ${branch}`)

    expect(git(main, 'status', '--porcelain')).toBe(before)
    expect(git(main, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe(head)
    expect(git(main, 'worktree', 'list').split('\n')).toHaveLength(1)
  }, 90000)

  it('TC-05: a non-ASCII, spaced file name is contributed (no crash)', () => {
    put('knowledge/domain/中文 笔记.md', 'clean')
    const r = run()
    expect(r.status, r.stderr).toBe(0)
    const branch = git(upstream, 'branch', '--list', 'knowledge/*').replace(/^[* ]+/, '')
    expect(git(upstream, '-c', 'core.quotePath=false', 'diff', '--name-only', 'main', branch)).toBe('knowledge/domain/中文 笔记.md')
  }, 90000)

  it('TC-06: refuses a symlink under knowledge/ instead of copying its target', () => {
    writeFileSync(join(work, 'secret.env'), 'TOKEN=abc')
    mkdirSync(join(main, 'knowledge/operational'), { recursive: true })
    symlinkSync(join(work, 'secret.env'), join(main, 'knowledge/operational/link.md'))
    const r = run()
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('knowledge/operational/link.md')
    expect(existsSync(ghLog)).toBe(false)
  }, 60000)

  it('TC-07: refuses when QA_SKILLS_MAIN_ROOT is not a qa-skills checkout', () => {
    const other = join(work, 'other')
    git(work, 'init', '-q', other)
    mkdirSync(join(other, 'knowledge'))
    writeFileSync(join(other, 'knowledge/x.md'), 'x')
    const r = spawnSync(process.execPath, [CLI], {
      timeout: NODE_TIMEOUT_MS, encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, QA_SKILLS_MAIN_ROOT: other, FAKE_GH_LOG: ghLog },
    })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/not a qa-skills checkout/)
    expect(existsSync(ghLog)).toBe(false)
  }, 60000)

  it('TC-08: leaves no temporary directory behind', () => {
    const before = readdirSync(tmpdir()).filter((n) => n.startsWith('qa-knowledge-')).length
    put('knowledge/operational/new.md', 'clean article')
    expect(run().status).toBe(0)
    expect(readdirSync(tmpdir()).filter((n) => n.startsWith('qa-knowledge-')).length).toBe(before)
  }, 90000)
})
