import { access, lstat, mkdtemp, mkdir, realpath, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createProductionOutputPolicy } from '../../lib/campaign/productionOutputPolicy.mjs'

const worktrees = primary => `worktree ${primary}\nHEAD ${'a'.repeat(40)}\nbranch refs/heads/main\n\nworktree ${primary}/.codex/worktrees/child\nHEAD ${'b'.repeat(40)}\nbranch refs/heads/topic\n`
const dependencies = ({ primary, listing = worktrees(primary) }) => ({
  runGit: async args => args.includes('worktree') ? listing : `${join(primary, '.git')}\n`,
})
const policy = input => createProductionOutputPolicy({ ...input, fs: { mkdir, realpath, lstat } })

describe('production output policy', () => {
  it('resolves a linked worktree invocation to the primary checkout campaign root', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'output-policy-')); const primary = join(sandbox, 'primary')
    try {
      await mkdir(join(primary, '.git'), { recursive: true })
      const result = await policy({ repoRoot: join(primary, '.codex/worktrees/child'), campaign: 'golden-backtest-v1', ...dependencies({ primary }) })
      expect(result.outputRoot).toBe(join(primary, 'output/plan-quality/golden-backtest-v1'))
      await result.assertSafe()
    } finally { await rm(sandbox, { recursive: true, force: true }) }
  })

  it.each([
    ['a Codex worktree override', primary => join(primary, '.codex/worktrees/child/output/plan-quality/golden-backtest-v1')],
    ['an outside override', primary => join(primary, '../outside')],
    ['a traversal override', primary => join(primary, 'output/plan-quality/../outside')],
  ])('rejects %s before creating directories', async (_name, build) => {
    const sandbox = await mkdtemp(join(tmpdir(), 'output-policy-')); const primary = join(sandbox, 'primary'); const requested = build(primary)
    try {
      await mkdir(join(primary, '.git'), { recursive: true })
      await expect(policy({ repoRoot: primary, campaign: 'golden-backtest-v1', requestedOutputRoot: requested, ...dependencies({ primary }) })).rejects.toThrow(/output root|primary|campaign/i)
      await expect(access(requested)).rejects.toThrow()
      await expect(access(join(primary, 'output'))).rejects.toThrow()
    } finally { await rm(sandbox, { recursive: true, force: true }) }
  })

  it('rejects a symlink escape and ambiguous primary-worktree layout', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'output-policy-')); const primary = join(sandbox, 'primary'); const outside = join(sandbox, 'outside')
    try {
      await Promise.all([mkdir(join(primary, '.git'), { recursive: true }), mkdir(outside)])
      await symlink(outside, join(primary, 'output'))
      await expect(policy({ repoRoot: primary, campaign: 'golden-backtest-v1', ...dependencies({ primary }) })).rejects.toThrow(/symlink|output root/i)
      await rm(join(primary, 'output'))
      const ambiguous = `${worktrees(primary)}\nworktree ${primary}\nHEAD ${'c'.repeat(40)}\n`
      await expect(policy({ repoRoot: primary, campaign: 'golden-backtest-v1', ...dependencies({ primary, listing: ambiguous }) })).rejects.toThrow(/ambiguous/i)
    } finally { await rm(sandbox, { recursive: true, force: true }) }
  })

  it('detects a post-validation symlink swap before a production write', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'output-policy-')); const primary = join(sandbox, 'primary'); const outside = join(sandbox, 'outside')
    try {
      await Promise.all([mkdir(join(primary, '.git'), { recursive: true }), mkdir(outside)])
      const result = await policy({ repoRoot: primary, campaign: 'golden-backtest-v1', ...dependencies({ primary }) })
      await rm(join(primary, 'output'), { recursive: true }); await symlink(outside, join(primary, 'output'))
      await expect(result.assertSafe()).rejects.toThrow(/symlink|changed|output root/i)
    } finally { await rm(sandbox, { recursive: true, force: true }) }
  })

  it('rejects a Grok managed primary before creating directories', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'output-policy-'))
    const primary = join(sandbox, '.grok', 'worktrees', 'repo', 'clone')
    try {
      await mkdir(join(primary, '.git'), { recursive: true })
      await expect(policy({
        repoRoot: primary,
        campaign: 'golden-backtest-v1',
        ...dependencies({ primary }),
      })).rejects.toThrow(/managed|primary/i)
      await expect(access(join(primary, 'output'))).rejects.toThrow()
    } finally { await rm(sandbox, { recursive: true, force: true }) }
  })

  it('permits an explicitly injected fixture root without consulting Git', async () => {
    const fixture = await mkdtemp(join(tmpdir(), 'output-policy-fixture-'))
    try {
      const result = await policy({ repoRoot: '/ignored', campaign: 'golden-backtest-v1', fixtureOutputRoot: fixture, runGit: async () => { throw new Error('must not run') } })
      expect(result.outputRoot).toBe(await realpath(fixture))
      await result.assertSafe()
    } finally { await rm(fixture, { recursive: true, force: true }) }
  })
})
