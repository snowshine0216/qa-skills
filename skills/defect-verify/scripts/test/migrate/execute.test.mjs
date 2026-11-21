import { describe, it, expect } from 'vitest'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, utimesSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { planMigration } from '../../lib/migrate/plan.mjs'
import { defaultWorktreeRoots, executeMigration, snapshotTrees } from '../../lib/migrate/execute.mjs'
import { T0, listing, makeWorld, writeAt } from './fixtures.mjs'

const NOW = new Date(Date.UTC(2026, 10, 21, 9, 30))
const QA_DEST = 'output/defect-verify/BCVE-11754/20261121T0407Z-claude'

const planFor = (w) => {
  const roots = [w.rtt(w.mainRoot), w.rtt(w.wt), join(w.qaRunsRoot, 'BCVE-11754')]
  const { trees, skipped } = snapshotTrees(roots)
  const plan = planMigration({ mainRoot: w.mainRoot, worktreeRoots: [w.wt], qaRunsRoot: w.qaRunsRoot, trees })
  return { ...plan, ignored: [...plan.ignored, ...skipped] }
}
const statuses = (report) => Object.fromEntries(report.items.map((i) => [i.id, i.status]))

describe('snapshotTrees', () => {
  it('records rel, size, mtime and sha256 per file and skips missing roots', () => {
    const w = makeWorld()
    const { trees, skipped } = snapshotTrees([join(w.qaRunsRoot, 'BCVE-11754'), join(w.base, 'nope')])
    expect(Object.keys(trees)).toEqual([join(w.qaRunsRoot, 'BCVE-11754')])
    const png = trees[join(w.qaRunsRoot, 'BCVE-11754')].find((e) => e.rel === 'tc-01.png')
    expect(png).toMatchObject({ size: 9, mtimeMs: T0 + 60_000, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) })
    expect(skipped).toEqual([])
  })

  it('reports a symlink and does not follow it', () => {
    const w = makeWorld()
    writeAt(join(w.base, 'outside/secret.md'), 'x')
    symlinkSync(join(w.base, 'outside'), join(w.qaRunsRoot, 'BCVE-11754/linked'))
    const { trees, skipped } = snapshotTrees([join(w.qaRunsRoot, 'BCVE-11754')])
    expect(trees[join(w.qaRunsRoot, 'BCVE-11754')].map((e) => e.rel).sort()).toEqual(['results.md', 'tc-01.png'])
    expect(skipped).toEqual([{ path: join(w.qaRunsRoot, 'BCVE-11754/linked'), reason: 'symlink' }])
  })
})

describe('defaultWorktreeRoots', () => {
  it('lists existing worktree dirs under .claude, .codex and .grok', () => {
    const w = makeWorld()
    mkdirSync(join(w.mainRoot, '.grok/worktrees/g1'), { recursive: true })
    expect(defaultWorktreeRoots(w.mainRoot)).toEqual([w.wt, join(w.mainRoot, '.grok/worktrees/g1')])
  })
})

describe('executeMigration dry-run', () => {
  it('reports every move and writes nothing', () => {
    const w = makeWorld()
    const before = listing(w.base)
    const report = executeMigration(planFor(w), { now: NOW })
    expect(listing(w.base)).toEqual(before)
    expect(report.manifestPath).toBeNull()
    expect(Object.values(statuses(report))).toEqual(['would-move', 'would-move', 'would-move', 'would-move'])
    expect(report.items.find((i) => i.id === 'qa-runs/BCVE-11754')).toMatchObject({ files: 2, bytes: 17 })
  })
})

describe('executeMigration apply', () => {
  it('moves everything, preserves mtimes, removes the sources and writes a manifest', () => {
    const w = makeWorld()
    const report = executeMigration(planFor(w), { apply: true, now: NOW })
    expect(new Set(Object.values(statuses(report)))).toEqual(new Set(['moved']))
    const shot = join(w.mainRoot, QA_DEST, 'screenshots/tc-01.png')
    expect(readFileSync(shot, 'utf8')).toBe('png-bytes')
    expect(statSync(shot).mtimeMs).toBe(T0 + 60_000)
    expect(readFileSync(join(w.mainRoot, QA_DEST, 'receipts/evidence.json'), 'utf8')).toBe('{"e":1}')
    expect(existsSync(join(w.mainRoot, 'output/defect-verify/BCIN-1/20261118T0101Z-claude/receipts/s.json'))).toBe(true)
    expect(existsSync(join(w.mainRoot, 'output/defect-verify/BCIN-9/20261119T0000Z-codex/results.md'))).toBe(true)
    expect(existsSync(w.rtt(w.mainRoot))).toBe(false)
    expect(existsSync(w.rtt(w.wt))).toBe(false)
    expect(readdirSync(w.qaRunsRoot)).toEqual(['20261121-grok'])
    expect(report.manifestPath).toBe(join(w.mainRoot, 'output/defect-verify/_migrated/20261121T0930Z.json'))
    const manifest = JSON.parse(readFileSync(report.manifestPath, 'utf8'))
    expect(manifest.moved).toHaveLength(4)
    expect(manifest.moved.find((m) => m.id === 'qa-runs/BCVE-11754')).toMatchObject({ files: 2, bytes: 17 })
    expect(manifest).toMatchObject({ skipped: [], conflict: [] })
  })

  it('a second apply plans nothing and changes nothing', () => {
    const w = makeWorld()
    executeMigration(planFor(w), { apply: true, now: NOW })
    const before = listing(join(w.mainRoot, 'output/defect-verify/BCIN-1'))
    const plan = planFor(w)
    expect(plan.moves).toEqual([])
    const report = executeMigration(plan, { apply: true, now: NOW })
    expect(report.items).toEqual([])
    expect(listing(join(w.mainRoot, 'output/defect-verify/BCIN-1'))).toEqual(before)
    expect(report.manifestPath).not.toBe(join(w.mainRoot, 'output/defect-verify/_migrated/20261121T0930Z.json'))
  })

  it('skips an identical destination left by an interrupted run, then removes the source', () => {
    const w = makeWorld()
    executeMigration(planFor(w), { apply: true, now: NOW })
    const restore = (fromRel, toRel) => {
      const src = join(w.mainRoot, QA_DEST, fromRel)
      const back = join(w.qaRunsRoot, 'BCVE-11754', toRel)
      mkdirSync(dirname(back), { recursive: true })
      copyFileSync(src, back)
      utimesSync(back, statSync(src).atime, statSync(src).mtime)
    }
    restore('results.md', 'results.md')
    restore('screenshots/tc-01.png', 'tc-01.png')
    const report = executeMigration(planFor(w), { apply: true, now: NOW })
    expect(statuses(report)).toEqual({ 'qa-runs/BCVE-11754': 'skipped' })
    expect(existsSync(join(w.qaRunsRoot, 'BCVE-11754'))).toBe(false)
  })

  it('a conflicting destination leaves both sides byte-identical', () => {
    const w = makeWorld()
    writeAt(join(w.mainRoot, 'output/defect-verify/BCIN-1/20261118T0101Z-claude/results.md'), 'different')
    const before = listing(w.base)
    const plan = planFor(w)
    const dry = executeMigration(plan, { now: NOW })
    expect(statuses(dry)['main/BCIN-1/20261118T0101Z-claude']).toBe('conflict')
    const report = executeMigration(plan, { apply: true, now: NOW })
    expect(statuses(report)['main/BCIN-1/20261118T0101Z-claude']).toBe('conflict')
    const after = listing(w.base)
    const sides = (l) => Object.entries(l).filter(([p]) => p.includes('BCIN-1'))
    expect(sides(after)).toEqual(sides(before))
    expect(existsSync(join(w.mainRoot, 'output/defect-verify/BCIN-1/20261118T0101Z-claude/receipts'))).toBe(false)
    expect(JSON.parse(readFileSync(report.manifestPath, 'utf8')).conflict.map((c) => c.id)).toEqual(['main/BCIN-1/20261118T0101Z-claude'])
  })
})
