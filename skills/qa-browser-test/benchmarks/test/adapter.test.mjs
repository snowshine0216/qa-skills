// De-stub coverage for the qa-browser-test eval adapter (Plan D).
import { describe, it, expect } from 'vitest'
import { adapter, runT1, runBrowserTestStage } from '../adapter.mjs'

describe('qa-browser-test adapter — de-stub', () => {
  it('is a valid adapter spec (defineAdapter did not throw)', () => {
    expect(adapter.name).toBe('qa-browser-test')
    expect(adapter.stages.map((s) => s.id)).toContain('stage_3_dependency_classification')
    expect(typeof adapter.runStage).toBe('function')
  })

  it('runT1() runs the real T1 corpus and passes (detection logic green)', () => {
    const report = runT1()
    expect(report.pass).toBe(true)
    expect(report.total).toBeGreaterThanOrEqual(8)
    expect(report.failed).toBe(0)
  })

  it('runStage no longer silently returns bare {ok:true} — default mode is an EXPLICIT deferral', async () => {
    const r = await adapter.runStage({ stageId: 'stage_3_dependency_classification', runDir: '/tmp/x', env: {} })
    expect(r.deferred).toBe('requires-live-agent-runtime')
    expect(r.stageId).toBe('stage_3_dependency_classification')
  })

  it('runBrowserTestStage in LIVE mode reports an explicit not-wired failure (not a fake pass)', () => {
    const r = runBrowserTestStage({ stageId: 'stage_3_dependency_classification', env: { QA_BROWSER_EVAL_LIVE: '1' } })
    expect(r.ok).toBe(false)
    expect(r.deferred).toBe('live-stage-entrypoint-not-wired')
  })
})
