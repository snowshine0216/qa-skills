// Proves the property createStrategyTestRepoFixture's template+clone design rests
// on: a clone is the same isolation a full rebuild gave, so tests cannot see each
// other's mutations.
//
// This exists because the refactor that introduced the template moved work out of
// the per-call path, and "still isolated" is exactly the kind of claim that is easy
// to assert and easy to be wrong about. Every test below MUTATES one fixture and
// then looks at another one — including one created AFTER the mutation, which is the
// case a shared directory would fail and a copy-on-write clone passes.
//
// The git assertions are the ones that matter most: `.git` lives inside the cloned
// tree, so index, HEAD, refs and config are per-fixture only if the clone really is
// a separate tree. A design that shared a single `.git` would pass every
// content-level check here and fail these.

import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { createStrategyTestRepoFixture } from './testHelpers.mjs'

// ONE declared budget, and it is arithmetic rather than a guess:
// lib/spawnBudget/rule.mjs wants sum(spawn timeout x attempts) + 5000ms of setup
// headroom, `spawnSync` takes one attempt, and the git-state test below makes
// EIGHT git calls through the `git()` helper — 8 x 4000 + 5000 = 37000, above the
// 35000 default. Every other test here stays on the default on purpose: their git
// calls sum well under it, and declaring a smaller number would tighten a test for
// no reason. The gate derived the 8 for me; the first hand count said 6.
//
// The fixture's own execs are NOT in that sum. They are issued by an imported
// helper, which is the IMPORTED-HELPER limit both spawn gates name, and they are
// bounded inside testHelpers.mjs instead.
const GIT_STATE_TEST_BUDGET_MS = 8 * SMALL_BINARY_TIMEOUT_MS + 5000

const RECIPE_WITH_TREE = {
  files: [{ path: 'skills/strategy-test/SKILL.md', content: '# recipe-overwritten\n' }],
  trees: [{ from: 'skills/strategy-knowledge/scripts', to: 'skills/strategy-knowledge' }],
}

const created = []
function fixture(recipe) {
  const made = createStrategyTestRepoFixture(recipe)
  created.push(made.repoRoot, made.runsRoot)
  return made
}

function git(repoRoot, args) {
  const result = spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS })
  expect(result.status, `git ${args.join(' ')}: ${result.stderr}`).toBe(0)
  return result.stdout.trim()
}

afterEach(() => {
  for (const dir of created.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('createStrategyTestRepoFixture — isolation', () => {
  it('gives the template-wide git add a separately bounded deadline', () => {
    const helperSource = readFileSync(new URL('./testHelpers.mjs', import.meta.url), 'utf8')
    expect(helperSource).toContain("const TEMPLATE_GIT_ADD_TIMEOUT_MS = 12000")
    expect(helperSource).toContain("mustSpawn('git', ['add', '.'], { cwd: root, timeout: TEMPLATE_GIT_ADD_TIMEOUT_MS })")
  })

  it('gives every caller a distinct tree that still contains the whole base recipe', () => {
    const a = fixture()
    const b = fixture()
    expect(a.repoRoot).not.toBe(b.repoRoot)
    expect(a.runsRoot).not.toBe(b.runsRoot)
    for (const { repoRoot } of [a, b]) {
      expect(existsSync(join(repoRoot, '.git'))).toBe(true)
      expect(existsSync(join(repoRoot, 'bin', 'strategy-test-run'))).toBe(true)
      expect(existsSync(join(repoRoot, 'lib', 'strategy-test'))).toBe(true)
      expect(existsSync(join(repoRoot, 'skills/strategy-test/drafts'))).toBe(true)
      expect(readFileSync(join(repoRoot, 'skills/strategy-test/SKILL.md'), 'utf8')).toBe('# strategy-test\n')
    }
  })

  it('does not leak a working-tree mutation to a fixture created AFTER it', () => {
    const a = fixture()
    writeFileSync(join(a.repoRoot, 'lib', 'POISON.mjs'), 'export const poisoned = true\n')
    writeFileSync(join(a.repoRoot, 'skills/strategy-test/SKILL.md'), '# mutated by A\n')
    rmSync(join(a.repoRoot, 'bin', 'strategy-test-run'))

    // Created after the mutation, so a shared directory would show all three.
    const b = fixture()
    expect(existsSync(join(b.repoRoot, 'lib', 'POISON.mjs'))).toBe(false)
    expect(readFileSync(join(b.repoRoot, 'skills/strategy-test/SKILL.md'), 'utf8')).toBe('# strategy-test\n')
    expect(existsSync(join(b.repoRoot, 'bin', 'strategy-test-run'))).toBe(true)
  })

  it('keeps the git index, HEAD and config per fixture', { timeout: GIT_STATE_TEST_BUDGET_MS }, () => {
    const a = fixture()
    const b = fixture()
    const headBefore = git(b.repoRoot, ['rev-parse', 'HEAD'])

    writeFileSync(join(a.repoRoot, 'ADDED.md'), 'a\n')
    git(a.repoRoot, ['add', 'ADDED.md'])
    git(a.repoRoot, ['config', 'user.name', 'MutatedByA'])
    git(a.repoRoot, ['commit', '-q', '-m', 'a-only'])

    // Index: B has nothing staged.
    expect(git(b.repoRoot, ['diff', '--cached', '--name-only'])).toBe('')
    // HEAD: A moved, B did not, and they are no longer the same commit.
    expect(git(b.repoRoot, ['rev-parse', 'HEAD'])).toBe(headBefore)
    expect(git(a.repoRoot, ['rev-parse', 'HEAD'])).not.toBe(headBefore)
    // Config: A's rewrite did not reach B.
    expect(git(b.repoRoot, ['config', 'user.name'])).toBe('T')
  })

  it('starts every fixture on a clean, fully committed tree', () => {
    const a = fixture()
    expect(git(a.repoRoot, ['status', '--porcelain'])).toBe('')
    expect(git(a.repoRoot, ['log', '--format=%s'])).toBe('init')

    writeFileSync(join(a.repoRoot, 'UNTRACKED.md'), 'x\n')
    expect(git(a.repoRoot, ['status', '--porcelain'])).toContain('UNTRACKED.md')

    // The next fixture is clean again despite A now being dirty.
    const b = fixture()
    expect(git(b.repoRoot, ['status', '--porcelain'])).toBe('')
  })

  it('survives a caller deleting its whole fixture, as every afterEach does', () => {
    const a = fixture()
    rmSync(a.repoRoot, { recursive: true, force: true })
    const b = fixture()
    expect(existsSync(join(b.repoRoot, 'lib', 'strategy-test'))).toBe(true)
    expect(existsSync(join(b.repoRoot, '.git'))).toBe(true)
  })

  it('folds a recipe into the same single commit, and keeps recipes apart', () => {
    const extended = fixture(RECIPE_WITH_TREE)
    // The recipe file overwrote the base one, and the recipe tree landed.
    expect(readFileSync(join(extended.repoRoot, 'skills/strategy-test/SKILL.md'), 'utf8')).toBe('# recipe-overwritten\n')
    expect(existsSync(join(extended.repoRoot, 'skills/strategy-knowledge/scripts'))).toBe(true)
    // Committed, not merely present: nothing is left dirty for the run to trip on.
    expect(git(extended.repoRoot, ['status', '--porcelain'])).toBe('')

    // A base fixture asked for after an extended one gets the BASE tree, not a
    // template the extended recipe seeded.
    const base = fixture()
    expect(existsSync(join(base.repoRoot, 'skills/strategy-knowledge/scripts'))).toBe(false)
    expect(readFileSync(join(base.repoRoot, 'skills/strategy-test/SKILL.md'), 'utf8')).toBe('# strategy-test\n')
    expect(git(base.repoRoot, ['status', '--porcelain'])).toBe('')
  })

  it('isolates a mutation made INSIDE a recipe-supplied tree', () => {
    const a = fixture(RECIPE_WITH_TREE)
    const target = join(a.repoRoot, 'skills/strategy-knowledge/scripts')
    mkdirSync(join(target, 'nested-by-a'), { recursive: true })
    writeFileSync(join(target, 'nested-by-a', 'note.txt'), 'a\n')

    const b = fixture(RECIPE_WITH_TREE)
    expect(existsSync(join(b.repoRoot, 'skills/strategy-knowledge/scripts'))).toBe(true)
    expect(existsSync(join(b.repoRoot, 'skills/strategy-knowledge/scripts/nested-by-a'))).toBe(false)
  })
})
