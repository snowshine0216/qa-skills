// ADR 0055 / security audit: `run.sh worktree --mode approved-draft --case <caseId>`: the worktree path, branch,
// checkout and base all derived from the case (lib/qa-review/fixContextIo.mjs); a fresh worktree per fix, its
// tests/wdio/node_modules copied and hashed, the facts recorded in the script-written work/worktree.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { BRANCH, createAreviewFixture, git, readJson, runApproved } from './areviewFixture.mjs'

// Each case builds a checkout with an origin and runs the verb up to twice: about 12 bounded git spawns.
const BUDGET_MS = 60000
const roots = []
const fixture = () => {
  const f = createAreviewFixture()
  roots.push(f.root)
  return f
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('run.sh worktree --mode approved-draft --case', () => {
  // Checkpoint F H2(c): the scheduler's git calls run with core.hooksPath=/dev/null and core.fsmonitor=false.
  it('runs no git hook of the checkout (worktree add would run post-checkout)', () => {
    const f = fixture()
    const marker = join(f.root, 'hook-ran')
    writeFileSync(join(f.repo, '.git', 'hooks', 'post-checkout'), `#!/bin/sh\ntouch '${marker}'\n`, { mode: 0o755 })
    expect(runApproved(f, 'worktree').status).toBe(0)
    expect(existsSync(marker)).toBe(false)
  }, BUDGET_MS)

  it('adds the derived worktree on the derived branch at origin/<profile branch>, node_modules copied, facts recorded', () => {
    const f = fixture()
    const result = runApproved(f, 'worktree')
    expect(result.status, result.stderr || result.stdout).toBe(0)
    const origin = git(f.repo, ['rev-parse', 'origin/m2021'])
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, worktree: f.worktree, branch: BRANCH, base: 'origin/m2021', sourceRevision: origin })
    expect(git(f.worktree, ['branch', '--show-current'])).toBe(BRANCH)
    expect(readFileSync(join(f.worktree, 'tests', 'wdio', 'node_modules', 'wdio', 'index.js'), 'utf8')).toBe('export {}\n')
    expect(git(f.worktree, ['status', '--porcelain', '--untracked-files=all'])).toBe('')
    expect(readJson(join(f.fixDir, 'work', 'worktree.json'))).toMatchObject({
      sourceRevision: origin, base: 'origin/m2021', branch: BRANCH, worktree: f.worktree,
      gitFile: readFileSync(join(f.worktree, '.git'), 'utf8'), nodeModules: { files: 1, digest: expect.stringMatching(/^sha256:[0-9a-f]{64}$/) },
    })
  }, BUDGET_MS)

  it('is fresh on a retry: a leftover worktree of the same branch is replaced, its edits gone', () => {
    const f = fixture()
    runApproved(f, 'worktree')
    writeFileSync(join(f.worktree, 'tests', 'wdio', 'specs', 'feature', 'example.spec.js'), 'edited\n')
    expect(runApproved(f, 'worktree').status).toBe(0)
    expect(readFileSync(join(f.worktree, 'tests', 'wdio', 'specs', 'feature', 'example.spec.js'), 'utf8')).toBe('editor.existingMethod()\n')
  }, BUDGET_MS)

  it('never removes a worktree of another branch, nor a folder that is not a worktree', () => {
    const f = fixture()
    git(f.repo, ['worktree', 'add', '-q', '-b', 'feature/mine', f.worktree, 'origin/m2021'])
    writeFileSync(join(f.worktree, 'mine.txt'), 'my work\n')
    expect(JSON.parse(runApproved(f, 'worktree').stdout)).toMatchObject({ ok: false, reason: expect.stringMatching(/feature\/mine/) })
    expect(existsSync(join(f.worktree, 'mine.txt'))).toBe(true)
  }, BUDGET_MS)

  it('attack: refuses another case than the session\'s, a case the data root does not hold, and any path argument', () => {
    const f = fixture()
    expect(JSON.parse(runApproved(f, 'worktree', [], { AUTOMATION_REVIEW_SESSION_CASE: 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC_OTHER' }).stdout))
      .toMatchObject({ ok: false, status: 'refused', reason: expect.stringMatching(/session case/) })
    const evil = runApproved({ ...f, caseId: 'afternoon:2026-11-18:wdio-jenkins:Menubar:TC_FIX_01' }, 'worktree')
    expect(JSON.parse(evil.stdout)).toMatchObject({ ok: false, reason: expect.stringMatching(/no run/) })
    mkdirSync(join(f.root, 'elsewhere'))
    expect(runApproved(f, 'worktree', ['--path', join(f.root, 'elsewhere')]).status).toBe(1)
    expect(existsSync(f.worktree)).toBe(false)
  }, BUDGET_MS)
})
