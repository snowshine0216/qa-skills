import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLI = resolve(__dirname, '../cutRelease.mjs')
const REPO = resolve(__dirname, '../../..')

let work, upstream, clone, bin, ghLog
const git = (cwd, ...args) => {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS })
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout.trim()
}
const seed = (changelog, version = '2.0.0') => {
  writeFileSync(join(clone, 'VERSION'), `${version}\n`)
  writeFileSync(join(clone, 'MIN_VERSION'), '2.0.0\n')
  writeFileSync(join(clone, 'CHANGELOG.md'), changelog)
  mkdirSync(join(clone, 'scripts'), { recursive: true })
  writeFileSync(join(clone, 'scripts/release-notes.sh'), readFileSync(join(REPO, 'scripts/release-notes.sh')))
  git(clone, 'add', '-A')
  git(clone, 'commit', '-qm', 'seed')
  git(clone, 'push', '-q', 'origin', 'main')
}
const run = (...args) =>
  spawnSync(process.execPath, [CLI, '--root', clone, ...args], {
    timeout: NODE_TIMEOUT_MS * 2,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_GH_LOG: ghLog,
      GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
  })
const CL = (body) => `## Unreleased\n${body}\n## v2.0.0 — 2026-12-01\n\n- old\n`

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'qa-release-'))
  upstream = join(work, 'up.git')
  clone = join(work, 'clone')
  bin = join(work, 'bin')
  ghLog = join(work, 'gh.log')
  mkdirSync(bin)
  writeFileSync(join(bin, 'gh'), '#!/usr/bin/env bash\nprintf "%s\\n" "$*" >> "$FAKE_GH_LOG"\nif [ "$1 $2" = "release create" ]; then echo "https://github.com/o/r/releases/tag/$3"; fi\n', { mode: 0o755 })
  git(work, 'init', '-q', '--bare', '-b', 'main', upstream)
  git(work, 'clone', '-q', upstream, clone)
})
afterEach(() => rmSync(work, { recursive: true, force: true }))

describe('lib/release/cutRelease.mjs', () => {
  it('TC-01: Fixed-only Unreleased → patch: bumps VERSION, cuts CHANGELOG, tags, pushes, creates the release', () => {
    seed(CL('\n### Fixed\n- a fix\n'))
    const r = run()
    expect(r.status, r.stderr).toBe(0)
    expect(r.stdout).toContain('v2.0.1')
    expect(git(upstream, 'show', 'main:VERSION')).toBe('2.0.1')
    expect(git(upstream, 'show', 'main:MIN_VERSION')).toBe('2.0.0')
    expect(git(upstream, 'show', 'main:CHANGELOG.md')).toMatch(/^## Unreleased\n\n## v2\.0\.1 — \d{4}-\d{2}-\d{2}\n\n### Fixed\n- a fix\n/)
    expect(git(upstream, 'tag', '--list')).toBe('v2.0.1')
    expect(git(upstream, 'log', '-1', '--format=%s', 'main')).toBe('chore: bump to v2.0.1')
    const gh = readFileSync(ghLog, 'utf8')
    expect(gh).toMatch(/^release create v2\.0\.1 --verify-tag --title v2\.0\.1 --notes-file \S+/m)
  }, 90000)

  it('TC-02: Added → minor', () => {
    seed(CL('\n### Added\n- a feature\n### Fixed\n- a fix\n'))
    expect(run().status).toBe(0)
    expect(git(upstream, 'show', 'main:VERSION')).toBe('2.1.0')
  }, 90000)

  it('TC-03: empty Unreleased → no release, exit 0, nothing pushed', () => {
    seed(CL('\n'))
    const r = run()
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/No release/)
    expect(git(upstream, 'tag', '--list')).toBe('')
    expect(existsSync(ghLog)).toBe(false)
  }, 90000)

  it('TC-04: --dry-run prints the plan and writes nothing', () => {
    seed(CL('\n### Breaking\n- big\n'))
    const r = run('--dry-run')
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('2.0.0 → 3.0.0 (major)')
    expect(git(upstream, 'show', 'main:VERSION')).toBe('2.0.0')
    expect(git(upstream, 'tag', '--list')).toBe('')
  }, 90000)

  it('TC-05: --pr merges the PR first, then releases from the updated main', () => {
    seed(CL('\n### Fixed\n- a fix\n'))
    const r = run('--pr', '1400')
    expect(r.status, r.stderr).toBe(0)
    const calls = readFileSync(ghLog, 'utf8').trim().split('\n')
    expect(calls[0]).toBe('pr merge 1400 --merge')
    expect(calls.at(-1)).toMatch(/^release create v2\.0\.1/)
  }, 90000)

  it('TC-06: leaves the caller checkout (branch, status) unchanged', () => {
    seed(CL('\n### Fixed\n- a fix\n'))
    git(clone, 'switch', '-q', '-c', 'feature')
    writeFileSync(join(clone, 'scratch.txt'), 'wip')
    const r = run()
    expect(r.status, r.stderr).toBe(0)
    expect(git(clone, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('feature')
    expect(git(clone, 'status', '--porcelain')).toBe('?? scratch.txt')
    expect(git(clone, 'worktree', 'list').split('\n')).toHaveLength(1)
  }, 90000)

  it('TC-07: refuses when the next tag already exists on origin', () => {
    seed(CL('\n### Fixed\n- a fix\n'))
    git(clone, 'tag', 'v2.0.1')
    git(clone, 'push', '-q', 'origin', 'v2.0.1')
    const r = run()
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/v2\.0\.1 already exists/)
    expect(git(upstream, 'show', 'main:VERSION')).toBe('2.0.0')
  }, 90000)

  it('TC-08: a refusing pre-push hook does not block the release push (release commit is VERSION + CHANGELOG only)', () => {
    seed(CL('\n### Fixed\n- a fix\n'))
    mkdirSync(join(clone, '.githooks'))
    writeFileSync(join(clone, '.githooks/pre-push'), '#!/usr/bin/env bash\necho REFUSED >&2\nexit 1\n', { mode: 0o755 })
    git(clone, 'config', 'core.hooksPath', join(clone, '.githooks'))
    const r = run()
    expect(r.status, r.stderr).toBe(0)
    expect(git(upstream, 'show', 'main:VERSION')).toBe('2.0.1')
    expect(git(upstream, 'tag', '--list')).toBe('v2.0.1')
  }, 90000)

  it('TC-09: a failed push exits 1 and reports it', () => {
    seed(CL('\n### Fixed\n- a fix\n'))
    writeFileSync(join(upstream, 'hooks', 'pre-receive'), '#!/usr/bin/env bash\nexit 1\n', { mode: 0o755 })
    const r = run()
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/\[release\] Error: git push/)
    expect(git(upstream, 'tag', '--list')).toBe('')
    expect(git(clone, 'tag', '--list')).toBe('')
    rmSync(join(upstream, 'hooks', 'pre-receive'))
    const retry = run()
    expect(retry.status, retry.stderr).toBe(0)
    expect(git(upstream, 'tag', '--list')).toBe('v2.0.1')
  }, 120000)
})
