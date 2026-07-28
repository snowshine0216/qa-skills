import { describe, it, expect } from 'vitest'
import { resolve } from 'node:path'
import { resolveStrategyTestRunsRoot } from '../../lib/pipeline/strategyTestBegin.mjs'

describe('resolveStrategyTestRunsRoot', () => {
  it('folds under the qa-browser-test run dir by default', () => {
    expect(resolveStrategyTestRunsRoot('/out/qa-browser-test/BCIN-8194/runs/r1', {}))
      .toBe('/out/qa-browser-test/BCIN-8194/runs/r1/strategy-test')
  })

  it('honours QA_STRATEGY_TEST_RUNS_ROOT as the escape hatch', () => {
    expect(resolveStrategyTestRunsRoot('/runs/r1', { QA_STRATEGY_TEST_RUNS_ROOT: '/elsewhere/runs' }))
      .toBe('/elsewhere/runs')
  })

  // Absolute either way, or bindStrategyTestRun records a path against repoRoot that mkdir
  // created against cwd — the BCIN-8194 stranding.
  it('returns an absolute path for a relative run dir and for a relative override', () => {
    const fromRunDir = resolveStrategyTestRunsRoot('rel/run', {})
    expect(fromRunDir).toBe(resolve('rel/run', 'strategy-test'))
    const fromOverride = resolveStrategyTestRunsRoot('/r', { QA_STRATEGY_TEST_RUNS_ROOT: 'rel/over' })
    expect(fromOverride).toBe(resolve('rel/over'))
  })

  // resolve('') answers cwd, which would silently scatter strategy-test runs wherever the
  // process happened to start. An empty override must read as "not set".
  it('treats an empty override as unset rather than resolving it to cwd', () => {
    expect(resolveStrategyTestRunsRoot('/runs/r1', { QA_STRATEGY_TEST_RUNS_ROOT: '' }))
      .toBe('/runs/r1/strategy-test')
  })
})
