import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildBenchmark, computeRoundHeadlines } from '../../aggregate.mjs'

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
