import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildBenchmark, buildPerPhaseMatrix, computeRoundHeadlines } from '../../aggregate.mjs'
import { __resetMaxRoundsCache } from '../../lib/retryConfig.mjs'

function makeRunDirWithEvalDir(featureId, phaseEvals = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'agg-'))
  mkdirSync(join(tmp, 'eval'), { recursive: true })
  for (const [phase, evaluation] of Object.entries(phaseEvals)) {
    writeFileSync(join(tmp, 'eval', `${phase}.json`), JSON.stringify(evaluation), 'utf8')
  }
  return tmp
}

describe('aggregate.buildBenchmark', () => {
  it('produces a benchmark with per_phase matrix from a single-case report', async () => {
    const runDir = makeRunDirWithEvalDir('X-1', {
      phase3: {
        phase: 'phase3',
        missing: false,
        duration_ms: 1500,
        validators: [
          { name: 'coverage_ledger_present', ok: true, failures: [] },
          { name: 'every_feature_has_scenarios', ok: true, failures: [] },
        ],
        artifact_paths: ['context/coverage_ledger_X-1.md'],
        quantitative: { scenario_units_count: 10 },
      },
      phase6: {
        phase: 'phase6',
        missing: false,
        duration_ms: 12000,
        validators: [
          { name: 'xmind_hierarchy', ok: true, failures: [] },
          { name: 'final_layering', ok: false, failures: ['layer X missing'] },
        ],
        artifact_paths: ['drafts/qa_plan_phase6_r1.md'],
      },
    })

    const benchmark = await buildBenchmark({
      ok: false,
      cases: [{ feature_id: 'X-1', run_dir: runDir, ok: false }],
      generated_at: '2026-04-17T00:00:00Z',
    })

    expect(benchmark.metadata.evals_run).toEqual(['X-1'])
    expect(benchmark.per_phase.phases).toContain('phase3')
    expect(benchmark.per_phase.cases).toEqual(['X-1'])
    expect(benchmark.per_phase.matrix['X-1']['phase3'].pass_rate).toBe(1)
    expect(benchmark.per_phase.matrix['X-1']['phase6'].pass_rate).toBe(0.5)
    expect(benchmark.per_phase.artifact_links['X-1']['phase6']).toContain('drafts/qa_plan_phase6_r1.md')
    expect(benchmark.runs[0].result.time_seconds).toBeCloseTo(13.5, 1)

    // Phases without an eval file show up as missing
    expect(benchmark.per_phase.matrix['X-1']['phase4a'].missing).toBe(true)
  })

  it('handles a report with no cases', async () => {
    const benchmark = await buildBenchmark({ cases: [] })
    expect(benchmark.runs).toEqual([])
    expect(benchmark.per_phase.cases).toEqual([])
  })

  it('sets runs[].result.tokens to null when no phase evals have token data', async () => {
    const runDir = makeRunDirWithEvalDir('X-2', {
      phase3: { phase: 'phase3', missing: false, duration_ms: 500, validators: [], artifact_paths: [] },
    })
    const benchmark = await buildBenchmark({
      cases: [{ feature_id: 'X-2', run_dir: runDir, ok: true }],
    })
    expect(benchmark.runs[0].result.tokens).toBeNull()
  })

  it('sums token totals from phase token side-cars when present', async () => {
    const runDir = makeRunDirWithEvalDir('X-3', {
      phase3: { phase: 'phase3', missing: false, duration_ms: 500, tokens: { input: 1000, output: 400, total: 1400 }, validators: [], artifact_paths: [] },
      phase6: { phase: 'phase6', missing: false, duration_ms: 8000, tokens: { input: 2000, output: 800, total: 2800 }, validators: [], artifact_paths: [] },
    })
    const benchmark = await buildBenchmark({
      cases: [{ feature_id: 'X-3', run_dir: runDir, ok: true }],
    })
    expect(benchmark.runs[0].result.tokens).toBe(4200)
  })
})

describe('aggregate — round headlines', () => {
  const phaseFiles = {
    // Two cases × (some retry phases, some not)
    BCIN_A: {
      phase4a: { round1_ok: true,  final_round: 1, rescue: false, exhausted: false },
      phase4b: { round1_ok: false, final_round: 2, rescue: true,  exhausted: false },
      phase6:  { round1_ok: true,  final_round: 1, rescue: false, exhausted: false },
      phase3:  {}, // no retry metadata → ignored
    },
    BCIN_B: {
      phase4a: { round1_ok: false, final_round: 3, rescue: false, exhausted: true  },
      phase4b: { round1_ok: true,  final_round: 1, rescue: false, exhausted: false },
      phase6:  { round1_ok: true,  final_round: 1, rescue: false, exhausted: false },
    },
  }

  it('counts round1-ok cells across all cases/phases', () => {
    const h = computeRoundHeadlines(phaseFiles)
    // 4 round1_ok out of 6 cells with retry metadata (phase3 excluded):
    // BCIN_A.phase4a (true), BCIN_A.phase6 (true),
    // BCIN_B.phase4b (true), BCIN_B.phase6 (true).
    expect(h.round1_pass_rate).toBeCloseTo(4 / 6)
    expect(h.retry_rescue_count).toBe(1) // only BCIN_A.phase4b
    expect(h.exhausted_count).toBe(1)    // only BCIN_B.phase4a
  })

  it('returns zeros when no cell has retry metadata', () => {
    const h = computeRoundHeadlines({ BCIN_A: { phase3: {} } })
    expect(h.round1_pass_rate).toBe(null)
    expect(h.retry_rescue_count).toBe(0)
    expect(h.exhausted_count).toBe(0)
  })
})

describe('aggregate — retry metadata forwarding', () => {
  it('forwards round1_ok/rescue/exhausted/final_round/run_dir into matrix cells', () => {
    const cases = [{
      feature_id: 'FEAT1',
      run_dir: 'runs/2026-04-18/FEAT1',
      phaseEvals: {
        phase4a: {
          validators: [], quantitative: {}, duration_ms: 100,
          round1_ok: false, rescue: true, exhausted: false, final_round: 2,
        },
        phase3: {
          validators: [], quantitative: {}, duration_ms: 50,
        },
      },
    }]
    const perPhase = buildPerPhaseMatrix(cases)
    const cell4a = perPhase.matrix.FEAT1.phase4a
    expect(cell4a.round1_ok).toBe(false)
    expect(cell4a.rescue).toBe(true)
    expect(cell4a.exhausted).toBe(false)
    expect(cell4a.final_round).toBe(2)
    expect(cell4a.run_dir).toBe('runs/2026-04-18/FEAT1')
    // phase3 has no retry fields — they pass through as undefined so the
    // dashboard's `typeof round1_ok === 'boolean'` check filters them out.
    expect(perPhase.matrix.FEAT1.phase3.round1_ok).toBeUndefined()
    expect(perPhase.matrix.FEAT1.phase3.rescue).toBeUndefined()
    expect(perPhase.matrix.FEAT1.phase3.exhausted).toBeUndefined()
    expect(perPhase.matrix.FEAT1.phase3.final_round).toBeUndefined()
    // run_dir is copied onto every cell (including non-retry phases) so
    // future dashboard affordances (e.g. "open artifact") can resolve paths.
    expect(perPhase.matrix.FEAT1.phase3.run_dir).toBe('runs/2026-04-18/FEAT1')
  })

  it('emits a missing cell without run_dir when the phaseEval is absent', () => {
    const cases = [{
      feature_id: 'FEAT2',
      run_dir: 'runs/2026-04-18/FEAT2',
      phaseEvals: {}, // no phase evals at all
    }]
    const perPhase = buildPerPhaseMatrix(cases)
    const cell = perPhase.matrix.FEAT2.phase4a
    expect(cell.missing).toBe(true)
    // The missing-branch object doesn't carry run_dir; dashboard doesn't
    // need it because the retry-metadata check short-circuits.
    expect(cell.run_dir).toBeUndefined()
  })
})

describe('aggregate — metadata max_rounds', () => {
  beforeEach(() => {
    __resetMaxRoundsCache()
  })
  afterEach(() => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetMaxRoundsCache()
  })

  it('includes max_rounds in benchmark metadata (default 3)', async () => {
    const benchmark = await buildBenchmark({ cases: [] })
    expect(benchmark.metadata.max_rounds).toBe(3)
  })

  it('reflects MAX_PHASE_ROUNDS when set', async () => {
    process.env.MAX_PHASE_ROUNDS = '4'
    const benchmark = await buildBenchmark({ cases: [] })
    expect(benchmark.metadata.max_rounds).toBe(4)
  })
})
