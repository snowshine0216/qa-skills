import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { runMigrate } from '../../lib/migrate/cli.mjs'
import { listing, makeWorld, writeAt } from './fixtures.mjs'

const NOW = new Date(Date.UTC(2026, 10, 21, 9, 30))
const depsFor = (w, over = {}) => ({ env: {}, home: w.home, mainRoot: w.mainRoot, now: NOW, ...over })

describe('runMigrate', () => {
  it('rejects unknown arguments with usage and exit 1', () => {
    const w = makeWorld()
    const res = runMigrate(['--force'], depsFor(w))
    expect(res.code).toBe(1)
    expect(res.stderr).toMatch(/Usage: .*migrate \[--apply\]/)
  })

  it('dry-runs by default: prints a table, writes nothing, exits 0', () => {
    const w = makeWorld()
    const before = listing(w.base)
    const res = runMigrate([], depsFor(w))
    expect(res.code).toBe(0)
    expect(listing(w.base)).toEqual(before)
    expect(res.stdout).toMatch(/DRY RUN/)
    expect(res.stdout).toMatch(/would-move\s+qa-runs\/BCVE-11754\s+2\s+17\s/)
    expect(res.stdout).toContain(`${join(w.qaRunsRoot, 'BCVE-11754')} -> ${join(w.mainRoot, 'output/defect-verify/BCVE-11754/20261121T0407Z-claude')}`)
  })

  it('finds worktrees under the main root by default and applies everything', () => {
    const w = makeWorld()
    const res = runMigrate(['--apply'], depsFor(w))
    expect(res.code).toBe(0)
    expect(res.stdout).toMatch(/moved\s+wt\/wt1\/BCVE-11754\/20261121T0522Z-jira-bot/)
    expect(res.stdout).toContain('Manifest: ' + join(w.mainRoot, 'output/defect-verify/_migrated/20261121T0930Z.json'))
    expect(existsSync(w.rtt(w.wt))).toBe(false)
    expect(readdirSync(w.qaRunsRoot)).toEqual(['20261121-grok'])
    const again = runMigrate(['--apply'], depsFor(w))
    expect(again.code).toBe(0)
    expect(again.stdout).toMatch(/Nothing to migrate/)
  })

  it('uses the injected worktree roots', () => {
    const w = makeWorld()
    const res = runMigrate([], depsFor(w, { listWorktreeRoots: () => [] }))
    expect(res.stdout).not.toMatch(/wt\/wt1/)
  })

  it('exits 2 on a conflict', () => {
    const w = makeWorld()
    writeAt(join(w.mainRoot, 'output/defect-verify/BCIN-1/20261118T0101Z-claude/results.md'), 'different')
    expect(runMigrate([], depsFor(w)).code).toBe(2)
    const res = runMigrate(['--apply'], depsFor(w))
    expect(res.code).toBe(2)
    expect(res.stdout).toMatch(/conflict\s+main\/BCIN-1\/20261118T0101Z-claude/)
  })

  it('reports a symlink as ignored and leaves it in place', () => {
    const w = makeWorld()
    writeAt(join(w.base, 'outside/secret.md'), 'x')
    const link = join(w.qaRunsRoot, 'BCVE-11754/linked')
    symlinkSync(join(w.base, 'outside'), link)
    const res = runMigrate(['--apply'], depsFor(w))
    expect(res.code).toBe(0)
    expect(res.stdout).toContain(`ignored  ${link} (symlink)`)
    expect(readdirSync(join(w.qaRunsRoot, 'BCVE-11754'))).toEqual(['linked'])
  })
})
