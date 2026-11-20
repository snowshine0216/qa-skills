// ADR 0055: `run.sh worktree --mode approved-draft`: a fresh web-dossier worktree per fix on
// areview/<profile>/<tc> from the fetched origin/<base>, with tests/wdio/node_modules cloned from the primary
// checkout. A local bare repository is the origin; nothing leaves the machine.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { runFix } from '../validation/fixture.mjs'

const roots = []
// Each case makes a bare origin, a clone and up to three worktree runs: up to 11 bounded git spawns (4 s each).
const WORKTREE_TEST_BUDGET_MS = 60000
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()

const setup = () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'fix-worktree-')))
  roots.push(root)
  const origin = join(root, 'origin.git')
  const primary = join(root, 'web-dossier')
  git(root, ['init', '-q', '--bare', '-b', 'm2021', origin])
  git(root, ['clone', '-q', origin, primary])
  git(primary, ['config', 'user.email', 'qa@example.test'])
  git(primary, ['config', 'user.name', 'QA'])
  mkdirSync(join(primary, 'tests', 'wdio', 'specs'), { recursive: true })
  writeFileSync(join(primary, 'tests', 'wdio', '.gitignore'), '/node_modules/\n')
  writeFileSync(join(primary, 'tests', 'wdio', 'specs', 'a.spec.js'), 'it("a")\n')
  git(primary, ['add', '.'])
  git(primary, ['commit', '-qm', 'base'])
  git(primary, ['push', '-q', 'origin', 'HEAD:m2021'])
  mkdirSync(join(primary, 'tests', 'wdio', 'node_modules', 'wdio'), { recursive: true })
  writeFileSync(join(primary, 'tests', 'wdio', 'node_modules', 'wdio', 'index.js'), 'export {}\n')
  return { root, origin, primary, path: join(root, 'fix-worktrees', 'afternoon', 'TC85654') }
}

const worktree = (s, branch = 'areview/afternoon/TC85654') => runFix(s, ['worktree', '--mode', 'approved-draft', '--repo', s.primary, '--base', 'm2021', '--branch', branch, '--path', s.path])

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('run.sh worktree --mode approved-draft', () => {
  it('adds the worktree on the fix branch at origin/<base>, node_modules cloned and ignored', () => {
    const s = setup()
    const result = worktree(s)
    expect(result.status, result.stderr || result.stdout).toBe(0)
    const body = JSON.parse(result.stdout)
    expect(body).toMatchObject({ ok: true, worktree: s.path, branch: 'areview/afternoon/TC85654', base: 'origin/m2021', sourceRevision: git(s.primary, ['rev-parse', 'origin/m2021']), nodeModules: 'copied' })
    expect(git(s.path, ['branch', '--show-current'])).toBe('areview/afternoon/TC85654')
    expect(readFileSync(join(s.path, 'tests', 'wdio', 'node_modules', 'wdio', 'index.js'), 'utf8')).toBe('export {}\n')
    expect(git(s.path, ['status', '--porcelain', '--untracked-files=all'])).toBe('')
    expect(git(s.primary, ['branch', '--show-current'])).toBe('m2021')
  }, WORKTREE_TEST_BUDGET_MS)

  it('is fresh on a retry: a leftover worktree of the same path is replaced, its edits gone', () => {
    const s = setup()
    worktree(s)
    writeFileSync(join(s.path, 'tests', 'wdio', 'specs', 'a.spec.js'), 'it("edited")\n')
    git(s.path, ['commit', '-qam', 'old attempt'])
    const result = worktree(s)
    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(readFileSync(join(s.path, 'tests', 'wdio', 'specs', 'a.spec.js'), 'utf8')).toBe('it("a")\n')
    expect(git(s.path, ['rev-parse', 'HEAD'])).toBe(git(s.primary, ['rev-parse', 'origin/m2021']))
  }, WORKTREE_TEST_BUDGET_MS)

  it('never removes a worktree of another branch (a person\'s worktree at that path stays)', () => {
    const s = setup()
    git(s.primary, ['worktree', 'add', '-q', '-b', 'feature/mine', s.path, 'origin/m2021'])
    writeFileSync(join(s.path, 'tests', 'wdio', 'specs', 'a.spec.js'), 'it("my work")\n')
    const result = worktree(s)
    expect(result.status).toBe(3)
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: false, reason: expect.stringMatching(/is a worktree of feature\/mine, not areview\/afternoon\/TC85654/) })
    expect(readFileSync(join(s.path, 'tests', 'wdio', 'specs', 'a.spec.js'), 'utf8')).toBe('it("my work")\n')
  }, WORKTREE_TEST_BUDGET_MS)

  it('refuses a branch outside areview/<profile>/<tc> and a path that is not its worktree', () => {
    const s = setup()
    expect(worktree(s, 'm2021').status).toBe(1)
    mkdirSync(s.path, { recursive: true })
    writeFileSync(join(s.path, 'keep.txt'), 'not a worktree\n')
    const result = worktree(s)
    expect(result.status).toBe(3)
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: false, reason: expect.stringMatching(/exists and is not a worktree/) })
    expect(existsSync(join(s.path, 'keep.txt'))).toBe(true)
  }, WORKTREE_TEST_BUDGET_MS)
})
