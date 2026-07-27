// Phase 1c (BCIN-8194) — the checkout-proof strategy-test run binding.
//
// BCIN-8194's run.json stored `strategy_test_run_dir` as the repo-root-RELATIVE
// "output/strategy-test/runs/BCIN-8194". Stage 1 resolved it against resolveRepoRoot(),
// which inside a worktree returns the WORKTREE root. That worktree
// (.claude/worktrees/bcin-8194-browser-test) was later deleted, taking its
// output/strategy-test/runs/BCIN-8194 with it. Every later stage ran from the main repo,
// where that relative path had never existed — so readRunState mapped ENOENT to
// RUN_NOT_ACTIVE and capture-finding degraded SILENTLY for days. The 37 zero-rows in the
// run's Findings Captured table are the visible tip of that.
//
// The fix is two-sided: store an absolute path plus the checkout it came from, and verify
// the binding at every stage boundary that consumes it instead of discovering it later.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  bindStrategyTestRun,
  resolveStrategyTestRunDir,
  assertStrategyTestRunUsable,
} from '../runBinding.mjs'

let root
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'runbinding-')) })
afterEach(() => { rmSync(root, { recursive: true, force: true }) })

function seedActiveRun(dir, status = 'active') {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'run_state.json'), JSON.stringify({ run_id: 'R', status, finalize_checkpoint: {} }))
  return dir
}

describe('bindStrategyTestRun (pure)', () => {
  it('stores the absolute run dir and the checkout root it was created from', () => {
    const bound = bindStrategyTestRun({ run_id: 'R' }, { runDir: '/abs/runs/R', repoRoot: '/abs/checkout' })
    expect(bound.strategy_test_run_dir).toBe('/abs/runs/R')
    expect(bound.strategy_test_run_checkout).toBe('/abs/checkout')
  })

  it('absolutizes a relative run dir against the checkout root', () => {
    const bound = bindStrategyTestRun({}, { runDir: 'output/strategy-test/runs/R', repoRoot: '/abs/checkout' })
    expect(bound.strategy_test_run_dir).toBe('/abs/checkout/output/strategy-test/runs/R')
  })

  it('does not mutate the run object passed in', () => {
    const before = { run_id: 'R' }
    bindStrategyTestRun(before, { runDir: '/abs/runs/R', repoRoot: '/abs/checkout' })
    expect(before).toEqual({ run_id: 'R' })
  })
})

describe('resolveStrategyTestRunDir (back-compat read)', () => {
  it('returns an absolute stored path unchanged', () => {
    expect(resolveStrategyTestRunDir({ strategy_test_run_dir: '/abs/runs/R' }, '/some/checkout'))
      .toBe('/abs/runs/R')
  })

  it('resolves a LEGACY relative value against the current checkout root', () => {
    expect(resolveStrategyTestRunDir({ strategy_test_run_dir: 'output/strategy-test/runs/R' }, '/cur'))
      .toBe('/cur/output/strategy-test/runs/R')
  })

  it('returns null when the field is absent or empty', () => {
    expect(resolveStrategyTestRunDir({}, '/cur')).toBeNull()
    expect(resolveStrategyTestRunDir({ strategy_test_run_dir: '' }, '/cur')).toBeNull()
    expect(resolveStrategyTestRunDir(null, '/cur')).toBeNull()
  })
})

describe('assertStrategyTestRunUsable', () => {
  it('returns the resolved dir for an existing, active run', async () => {
    const dir = seedActiveRun(join(root, 'runs', 'R'))
    const resolved = await assertStrategyTestRunUsable({ strategy_test_run_dir: dir }, { repoRoot: root, stage: 'execution' })
    expect(resolved).toBe(dir)
  })

  it('accepts a LEGACY relative binding when the directory really exists in this checkout', async () => {
    seedActiveRun(join(root, 'output', 'strategy-test', 'runs', 'R'))
    const resolved = await assertStrategyTestRunUsable(
      { strategy_test_run_dir: 'output/strategy-test/runs/R' },
      { repoRoot: root, stage: 'test_plan' },
    )
    expect(resolved).toBe(join(root, 'output', 'strategy-test', 'runs', 'R'))
  })

  it('throws typed STRATEGY_TEST_RUN_UNUSABLE when the directory is gone', async () => {
    const err = await assertStrategyTestRunUsable(
      { strategy_test_run_dir: join(root, 'deleted-worktree', 'runs', 'R') },
      { repoRoot: root, stage: 'execution' },
    ).catch((e) => e)
    expect(err.code).toBe('STRATEGY_TEST_RUN_UNUSABLE')
    expect(err.message).toMatch(/execution/)
  })

  it('names the rebind remediation in the error, so the run is repairable not lost', async () => {
    const err = await assertStrategyTestRunUsable(
      { strategy_test_run_dir: join(root, 'gone') },
      { repoRoot: root, stage: 'review' },
    ).catch((e) => e)
    expect(err.message).toMatch(/rebind/)
  })

  it('reports the originating checkout when it differs from the current one — the real BCIN-8194 chain', async () => {
    const err = await assertStrategyTestRunUsable(
      {
        strategy_test_run_dir: '/repo/.claude/worktrees/bcin-8194-browser-test/output/strategy-test/runs/BCIN-8194',
        strategy_test_run_checkout: '/repo/.claude/worktrees/bcin-8194-browser-test',
      },
      { repoRoot: '/repo', stage: 'execution' },
    ).catch((e) => e)
    expect(err.code).toBe('STRATEGY_TEST_RUN_UNUSABLE')
    expect(err.message).toMatch(/bcin-8194-browser-test/)
  })

  it('throws when run_state.json is missing (the RUN_NOT_ACTIVE that used to degrade silently)', async () => {
    const dir = join(root, 'runs', 'no-state')
    mkdirSync(dir, { recursive: true })
    const err = await assertStrategyTestRunUsable({ strategy_test_run_dir: dir }, { repoRoot: root, stage: 'execution' })
      .catch((e) => e)
    expect(err.code).toBe('STRATEGY_TEST_RUN_UNUSABLE')
    expect(err.message).toMatch(/RUN_NOT_ACTIVE/)
  })

  it('throws when the run is finalized rather than active', async () => {
    const dir = seedActiveRun(join(root, 'runs', 'done'), 'finalized')
    const err = await assertStrategyTestRunUsable({ strategy_test_run_dir: dir }, { repoRoot: root, stage: 'execution' })
      .catch((e) => e)
    expect(err.code).toBe('STRATEGY_TEST_RUN_UNUSABLE')
    expect(err.message).toMatch(/finalized/)
  })

  it('throws when the binding is absent entirely', async () => {
    const err = await assertStrategyTestRunUsable({}, { repoRoot: root, stage: 'execution' }).catch((e) => e)
    expect(err.code).toBe('STRATEGY_TEST_RUN_UNUSABLE')
  })
})
