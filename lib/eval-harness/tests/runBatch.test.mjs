import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runBatch } from '../runBatch.mjs'
import { defineAdapter } from '../adapter.mjs'

function makeAdapter(overrides = {}) {
  return defineAdapter({
    name: 'batch-adapter',
    version: '0.0.1',
    stages: [{ id: 'stage_a', retryable: false }],
    loadCase: async () => ({}),
    runStage: async () => ({ ok: true }),
    ...overrides,
  })
}

const THREE_CASES = [
  { id: 'C1', fixture: 'f1' },
  { id: 'C2', fixture: 'f2' },
  { id: 'C3', fixture: 'f3' },
]

describe('runBatch', () => {
  let runRoot
  beforeEach(() => { runRoot = mkdtempSync(join(tmpdir(), 'runbatch-')) })
  afterEach(() => { rmSync(runRoot, { recursive: true, force: true }) })

  it('returns a BatchReport with required fields', async () => {
    const report = await runBatch(makeAdapter(), THREE_CASES, { runRoot })
    expect(report.adapter).toBe('batch-adapter')
    expect(typeof report.startedAt).toBe('string')
    expect(typeof report.endedAt).toBe('string')
    expect(report.cases).toHaveLength(3)
    expect(report.aggregate).toBeDefined()
  })

  it('all case verdicts are included in cases array', async () => {
    const report = await runBatch(makeAdapter(), THREE_CASES, { runRoot })
    expect(report.cases.map((c) => c.caseId).sort()).toEqual(['C1', 'C2', 'C3'])
    expect(report.cases.every((c) => c.verdict === 'pass')).toBe(true)
  })

  it('aggregate.pass_rate reflects mixed outcomes', async () => {
    const adapter = makeAdapter({
      loadCase: async ({ caseDef }) => ({ pass: caseDef.id !== 'C1' }),
      runStage: async ({ caseCtx }) => ({ ok: caseCtx?.pass ?? true }),
    })
    const report = await runBatch(adapter, THREE_CASES, { runRoot })
    expect(report.aggregate.pass_rate).toBeCloseTo(2 / 3, 5)
  })

  it('each case gets an isolated runDir', async () => {
    const seenDirs = []
    const adapter = makeAdapter({
      runStage: async ({ runDir }) => { seenDirs.push(runDir); return { ok: true } },
    })
    await runBatch(adapter, THREE_CASES, { runRoot })
    expect(new Set(seenDirs).size).toBe(THREE_CASES.length)
  })

  it('cleanup=true removes runDirs after completion (default)', async () => {
    const seenDirs = []
    const adapter = makeAdapter({
      runStage: async ({ runDir }) => { seenDirs.push(runDir); return { ok: true } },
    })
    await runBatch(adapter, THREE_CASES, { runRoot, cleanup: true })
    for (const dir of seenDirs) {
      expect(existsSync(dir)).toBe(false)
    }
  })

  it('cleanup=false leaves runDirs intact', async () => {
    const seenDirs = []
    const adapter = makeAdapter({
      runStage: async ({ runDir }) => { seenDirs.push(runDir); return { ok: true } },
    })
    await runBatch(adapter, THREE_CASES, { runRoot, cleanup: false })
    for (const dir of seenDirs) {
      expect(existsSync(dir)).toBe(true)
    }
  })

  it('concurrency cap — at most N cases run in parallel', async () => {
    let active = 0
    let maxActive = 0
    const concurrency = 2
    const manyCases = Array.from({ length: 6 }, (_, i) => ({ id: `MC${i}`, fixture: 'f' }))
    const adapter = makeAdapter({
      runStage: async () => {
        active++
        maxActive = Math.max(maxActive, active)
        await new Promise((r) => setTimeout(r, 30))
        active--
        return { ok: true }
      },
    })
    await runBatch(adapter, manyCases, { runRoot, concurrency })
    expect(maxActive).toBeLessThanOrEqual(concurrency)
  })

  it('concurrency > 1 — multiple cases run in parallel (faster than serial)', async () => {
    const manyCases = Array.from({ length: 4 }, (_, i) => ({ id: `P${i}`, fixture: 'f' }))
    const adapter = makeAdapter({
      runStage: async () => {
        await new Promise((r) => setTimeout(r, 50))
        return { ok: true }
      },
    })
    const t0 = Date.now()
    await runBatch(adapter, manyCases, { runRoot, concurrency: 4 })
    const elapsed = Date.now() - t0
    // Serial would take ~200ms; parallel with 4 should be ~50-80ms
    expect(elapsed).toBeLessThan(150)
  })

  it('empty case list returns empty batch report with zero pass_rate', async () => {
    const report = await runBatch(makeAdapter(), [], { runRoot })
    expect(report.cases).toHaveLength(0)
    expect(report.aggregate.pass_rate).toBe(0)
  })

  it('startedAt is at or before endedAt', async () => {
    const report = await runBatch(makeAdapter(), THREE_CASES, { runRoot })
    expect(new Date(report.startedAt).getTime()).toBeLessThanOrEqual(
      new Date(report.endedAt).getTime(),
    )
  })

  it('aggregate includes first_pass_quality_mean', async () => {
    const report = await runBatch(makeAdapter(), THREE_CASES, { runRoot })
    expect(typeof report.aggregate.first_pass_quality_mean === 'number' ||
      report.aggregate.first_pass_quality_mean === null).toBe(true)
  })

  it('runDir is cleaned up when runStage throws — error verdict, no leak', async () => {
    const allocatedDirs = []
    const adapter = makeAdapter({
      runStage: async ({ runDir }) => {
        allocatedDirs.push(runDir)
        throw new Error('stage failure')
      },
    })
    // runCase wraps the throw in verdict=error, so runBatch succeeds (no throw)
    const report = await runBatch(adapter, THREE_CASES, { runRoot, cleanup: true })
    expect(report.cases.every((c) => c.verdict === 'error')).toBe(true)
    for (const dir of allocatedDirs) {
      expect(existsSync(dir)).toBe(false)
    }
  })

  it('runDirs cleaned up for all cases including those producing error verdict', async () => {
    const allocatedDirs = []
    let callCount = 0
    const adapter = makeAdapter({
      runStage: async ({ runDir }) => {
        callCount++
        allocatedDirs.push(runDir)
        if (callCount === 3) throw new Error('third case explodes')
        return { ok: true }
      },
    })
    const report = await runBatch(adapter, THREE_CASES, { runRoot, cleanup: true, concurrency: 1 })
    expect(report.cases.find((c) => c.caseId === 'C3').verdict).toBe('error')
    expect(allocatedDirs.length).toBe(3)
    for (const dir of allocatedDirs) {
      expect(existsSync(dir)).toBe(false)
    }
  })

  // Issue #4: fixtureDir forwarded to loadCase
  it('fixtureDir from caseDef.fixture is forwarded to adapter.loadCase when the directory exists', async () => {
    const fixtureDir = mkdtempSync(join(tmpdir(), 'fixture-'))
    const received = []
    const adapter = makeAdapter({
      loadCase: async (arg) => { received.push(arg); return {} },
    })
    try {
      await runBatch(adapter, [{ id: 'C1', fixture: fixtureDir }], { runRoot })
    } finally {
      rmSync(fixtureDir, { recursive: true, force: true })
    }
    expect(received[0]).toMatchObject({ caseDef: { id: 'C1' }, fixtureDir })
  })

  // Issue #2: suite field propagated to case reports
  it('suite from caseDef is propagated to each case report', async () => {
    const caseDefs = [
      { id: 'C1', fixture: 'f1', suite: 'regression' },
      { id: 'C2', fixture: 'f2', suite: 'capability' },
      { id: 'C3', fixture: 'f3' },
    ]
    const report = await runBatch(makeAdapter(), caseDefs, { runRoot })
    const c1 = report.cases.find((c) => c.caseId === 'C1')
    const c2 = report.cases.find((c) => c.caseId === 'C2')
    const c3 = report.cases.find((c) => c.caseId === 'C3')
    expect(c1.suite).toBe('regression')
    expect(c2.suite).toBe('capability')
    expect(c3.suite).toBeUndefined()
  })

  it('returns runId in batch report', async () => {
    const report = await runBatch(makeAdapter(), THREE_CASES, { runRoot, runId: 'run-test-123' })
    expect(report.runId).toBe('run-test-123')
  })

  it('auto-generates runId when not provided', async () => {
    const report = await runBatch(makeAdapter(), THREE_CASES, { runRoot })
    expect(typeof report.runId).toBe('string')
    expect(report.runId.length).toBeGreaterThan(0)
  })

  it('throws a clear error when runRoot is undefined', async () => {
    await expect(
      runBatch(makeAdapter(), THREE_CASES, { runRoot: undefined }),
    ).rejects.toThrow(/runRoot/)
  })

  it('collects ALL infrastructure failures, not just the first', async () => {
    // Use a regular file as runRoot — allocIsolatedRunDir will fail with ENOTDIR for all cases
    const badRoot = join(tmpdir(), `bad-root-${Date.now()}`)
    writeFileSync(badRoot, 'block')
    let caughtErr
    try {
      await runBatch(makeAdapter(), THREE_CASES, { runRoot: badRoot, cleanup: false })
    } catch (e) {
      caughtErr = e
    } finally {
      rmSync(badRoot, { force: true })
    }
    expect(caughtErr).toBeDefined()
    // All 3 case tasks fail — error must surface all of them, not just the first
    const errors = caughtErr instanceof AggregateError ? caughtErr.errors : [caughtErr]
    expect(errors.length).toBe(3)
  })

  it('aggregate.unexpected_count counts cases where actual verdict != expected_verdict', async () => {
    const caseDefs = [
      { id: 'C1', fixture: 'f1', expected_verdict: 'pass' },
      { id: 'C2', fixture: 'f2', expected_verdict: 'fail' },
      { id: 'C3', fixture: 'f3' },
    ]
    const adapter = makeAdapter()
    const report = await runBatch(adapter, caseDefs, { runRoot })
    // C1 passes with expected_verdict=pass → match
    // C2 passes with expected_verdict=fail → mismatch
    // C3 has no expected_verdict → not counted
    expect(report.aggregate.unexpected_count).toBe(1)
  })

  // Task 2: batch cases preserve featureId / phaseId / expectedDir
  it('batch cases preserve featureId, phaseId, and expectedDir on case reports', async () => {
    const caseDefs = [
      {
        id: 'BCFR-3801-phase3',
        featureId: 'BCFR-3801',
        phaseId: 'phase3',
        expectedDir: '/fixtures/bcfr-3801',
        fixture: 'f1',
        suite: 'regression',
      },
      { id: 'SIMPLE-01', fixture: 'f2' },
    ]
    const report = await runBatch(makeAdapter(), caseDefs, { runRoot })
    const phase = report.cases.find((c) => c.caseId === 'BCFR-3801-phase3')
    const simple = report.cases.find((c) => c.caseId === 'SIMPLE-01')

    expect(phase.featureId).toBe('BCFR-3801')
    expect(phase.phaseId).toBe('phase3')
    expect(phase.expectedDir).toBe('/fixtures/bcfr-3801')
    expect(phase.suite).toBe('regression')

    // SIMPLE-01 has no explicit featureId — falls back to caseDef.id
    expect(simple.featureId).toBe('SIMPLE-01')
    expect(simple.phaseId).toBeUndefined()
    expect(simple.expectedDir).toBeUndefined()
    expect(simple.suite).toBeUndefined()
  })
})
