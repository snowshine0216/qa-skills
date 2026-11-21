// Checkpoint F H2(c): every scheduler-side git command of approved-draft runs with the gitdir the worktree verb recorded
// (GIT_DIR / GIT_WORK_TREE: the worktree's own .git pointer is never followed) and with core.fsmonitor / core.hooksPath
// neutralised; the repository's hook / checker scripts get a scrubbed environment with the same pinning. The attack:
// the sandboxed run rewrites <worktree>/.git to a gitdir whose config runs a command (core.fsmonitor) at the next git
// call outside the sandbox.
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { isolatedGit, repoIsolation, repositoryScriptEnv } from '../../lib/approved/repoIsolation.mjs'
import { scanWorktree } from '../../lib/scan/scanCommand.mjs'
import { readChangedPaths } from '../../lib/validation/changedPaths.mjs'

const GITDIR = '/data/web-dossier/.git/worktrees/J-TC1'
const WORKTREE = '/data/output/automation-review/fix-worktrees/afternoon/J-TC1'

describe('repoIsolation', () => {
  it('pins GIT_DIR / GIT_WORK_TREE to the recorded gitdir and turns off fsmonitor and hooks', () => {
    expect(repoIsolation({ gitdir: GITDIR, worktree: WORKTREE })).toEqual({
      args: ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null'],
      env: { GIT_DIR: GITDIR, GIT_WORK_TREE: WORKTREE },
    })
  })

  it('isolatedGit prefixes the config arguments and merges the pinning into the environment; none → unchanged', () => {
    const isolation = repoIsolation({ gitdir: GITDIR, worktree: WORKTREE })
    expect(isolatedGit(isolation, ['status'], { PATH: '/usr/bin' })).toEqual({
      args: ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', 'status'],
      env: { PATH: '/usr/bin', GIT_DIR: GITDIR, GIT_WORK_TREE: WORKTREE },
    })
    expect(isolatedGit(undefined, ['status'], { PATH: '/usr/bin' })).toEqual({ args: ['status'], env: { PATH: '/usr/bin' } })
  })

  it('the repository scripts get the scrubbed environment, the pinned gitdir and fsmonitor off (their own git calls)', () => {
    const env = repositoryScriptEnv(repoIsolation({ gitdir: GITDIR, worktree: WORKTREE }), { PATH: '/usr/bin', LANG: 'C', HEADLESS: '1' })
    expect(env).toEqual({
      PATH: '/usr/bin', LANG: 'C', HEADLESS: '1', GIT_DIR: GITDIR, GIT_WORK_TREE: WORKTREE,
      GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: 'false',
    })
  })
})

// Each case builds a checkout, a worktree and a clone: about 10 bounded git spawns.
const BUDGET_MS = 60000
const roots = []
afterEach(() => { for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true }) })

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()

// A checkout, a linked worktree on a committed candidate, and the attack: its .git pointer names an evil gitdir whose
// core.fsmonitor writes a marker.
const tampered = () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'git-isolation-')))
  roots.push(root)
  const repo = join(root, 'repo')
  git(root, ['init', '-q', '-b', 'main', repo])
  git(repo, ['config', 'user.email', 'qa@example.test'])
  git(repo, ['config', 'user.name', 'QA'])
  writeFileSync(join(repo, 'a.js'), 'a\n')
  git(repo, ['add', '.'])
  git(repo, ['commit', '-qm', 'base'])
  const worktree = join(root, 'wt')
  git(repo, ['worktree', 'add', '-q', '-b', 'fix', worktree])
  writeFileSync(join(worktree, 'a.js'), 'b\n')
  git(worktree, ['commit', '-qam', 'candidate'])
  const gitdir = realpathSync(join(repo, '.git', 'worktrees', 'wt'))
  const evil = join(root, 'evil')
  git(root, ['clone', '-q', repo, evil])
  const marker = join(root, 'escaped')
  const hook = join(root, 'fsmonitor.sh')
  writeFileSync(hook, `#!/bin/sh\ntouch '${marker}'\nexit 1\n`)
  chmodSync(hook, 0o755)
  git(evil, ['config', 'core.fsmonitor', hook])
  writeFileSync(join(worktree, '.git'), `gitdir: ${join(evil, '.git')}\n`)
  return { worktree, gitdir, marker, isolation: repoIsolation({ gitdir, worktree }) }
}

describe('scan and changed paths with the isolation (attack: a rewritten .git pointer)', () => {
  it('without the isolation, git follows the pointer and runs the evil fsmonitor (the attack is real)', async () => {
    const t = tampered()
    await scanWorktree({ worktreePath: t.worktree, baseRef: 'main' })
    expect(existsSync(t.marker)).toBe(true)
  }, BUDGET_MS)

  it('with the isolation, scanWorktree reads the recorded gitdir and runs nothing of the evil config', async () => {
    const t = tampered()
    const scan = await scanWorktree({ worktreePath: t.worktree, baseRef: 'main', gitIsolation: t.isolation })
    expect(scan).toMatchObject({ ok: true, safetyScan: { candidateRevision: git(t.worktree, ['--git-dir', t.gitdir, 'rev-parse', 'HEAD']) } })
    expect(existsSync(t.marker)).toBe(false)
  }, BUDGET_MS)

  it('with the isolation, readChangedPaths reads the recorded gitdir and runs nothing of the evil config', async () => {
    const t = tampered()
    const base = git(t.worktree, ['--git-dir', t.gitdir, 'rev-parse', 'main'])
    const changed = await readChangedPaths({ worktreePath: t.worktree, sourceRevision: base, gitIsolation: t.isolation })
    expect(changed).toMatchObject({ ok: true, changes: [{ path: 'a.js', action: 'modify' }] })
    expect(existsSync(t.marker)).toBe(false)
  }, BUDGET_MS)
})
