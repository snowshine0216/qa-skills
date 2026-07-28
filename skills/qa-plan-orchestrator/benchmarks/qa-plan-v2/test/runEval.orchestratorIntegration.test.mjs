import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { isOrchestratorMode, getPhaseMaxRoundsForEval } from '../run-eval.mjs'
import { __resetMaxRoundsCache } from '../lib/retryConfig.mjs'
import { __resetPhaseRetryCache } from '../lib/phaseRetryConfig.mjs'
import { buildPhaseCases } from '../lib/phaseMatrix.mjs'

describe('run-eval - orchestrator integration', () => {
  beforeEach(() => {
    __resetMaxRoundsCache()
    __resetPhaseRetryCache()
  })

  afterEach(() => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetMaxRoundsCache()
    __resetPhaseRetryCache()
  })

  // Dispatch mode is no longer selectable at runtime (CLAUDE.md "Spawn Bridge"),
  // so this predicate is a constant. It survives only because callers branch on
  // it; the assertion keeps that fact visible rather than deleting the coverage.
  it('reports orchestrator mode unconditionally, with no environment input', () => {
    expect(isOrchestratorMode()).toBe(true)
  })

  it('should use phase-specific max rounds', () => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetPhaseRetryCache()

    expect(getPhaseMaxRoundsForEval('phase4a')).toBe(5)
    expect(getPhaseMaxRoundsForEval('phase4b')).toBe(3)
    expect(getPhaseMaxRoundsForEval('phase3')).toBe(1)
  })

  it('should respect global override for all phases', () => {
    process.env.MAX_PHASE_ROUNDS = '2'
    __resetPhaseRetryCache()

    expect(getPhaseMaxRoundsForEval('phase4a')).toBe(2)
    expect(getPhaseMaxRoundsForEval('phase4b')).toBe(2)
  })
})

describe('run-eval-orchestrator integration', () => {
  it('builds one qa-plan case-runner agent per canonical phase case', async () => {
    const { buildCaseRunnerAgents } = await import('../../../scripts/run-eval-orchestrator.mjs')
    const caseDefs = buildPhaseCases()

    const agents = buildCaseRunnerAgents(caseDefs, {
      runId: 'run-1',
      resultsRoot: '/tmp/qa-plan-results',
      runsRoot: '/tmp/qa-plan-runs',
    })

    expect(agents).toHaveLength(14)
    expect(agents[0]).toMatchObject({
      agentId: caseDefs[0].id,
      agentName: 'qa-plan-eval-case-runner',
      outputFile: `/tmp/qa-plan-results/run-1/${caseDefs[0].id}/result.json`,
    })
    expect(agents[0].prompt).toContain(`caseId:    ${caseDefs[0].id}`)
    expect(agents[0].prompt).toContain(`featureId: ${caseDefs[0].featureId}`)
    expect(agents[0].prompt).toContain(`phaseId:   ${caseDefs[0].phaseId}`)
  })

  it('marks copilot runs as non-authoritative with configured-only eval model metadata', async () => {
    const { buildOrchestratorReport } = await import('../../../scripts/run-eval-orchestrator.mjs')
    const [caseDef] = buildPhaseCases()
    const report = buildOrchestratorReport({
      caseDefs: [caseDef],
      payloads: [{
        caseId: caseDef.id,
        featureId: caseDef.featureId,
        phaseId: caseDef.phaseId,
        ok: true,
        durationMs: 18,
        caseElapsedMs: 25,
        tokens: { input: 0, output: 0, total: 0, cache_read: 0, cache_creation: 0 },
        cost_usd: 0,
        model: null,
        evaluation: {
          phaseId: caseDef.phaseId,
          validators: [{ name: 'validator_ok', ok: true, failures: [] }],
          quantitative: null,
          artifact_paths: ['drafts/example.md'],
          notes: [],
        },
        guardrails: [],
        judge: null,
        error: null,
      }],
      startedAt: '2026-04-24T00:00:00.000Z',
      endedAt: '2026-04-24T00:00:25.000Z',
      env: { SUBAGENT_RUNTIME: 'copilot' },
      configuredEvalModel: 'claude-sonnet-4-6',
    })

    expect(report.aggregate.authoritative).toBe(false)
    expect(report.aggregate.eval_model).toBe('claude-sonnet-4-6')
    expect(report.aggregate.eval_model_source).toBe('configured-only')
    expect(report.cases[0]).toMatchObject({
      caseId: caseDef.id,
      verdict: 'pass',
      phaseId: caseDef.phaseId,
    })
  })

  it('uses observed model metadata for authoritative claude runs and reports dispatch spread from stamped times', async () => {
    const { buildOrchestratorReport } = await import('../../../scripts/run-eval-orchestrator.mjs')
    const allCases = buildPhaseCases()
    const caseDefs = [allCases[0], allCases[7]]
    const payloads = caseDefs.map((caseDef) => ({
      caseId: caseDef.id,
      featureId: caseDef.featureId,
      phaseId: caseDef.phaseId,
      ok: true,
      durationMs: 18,
      caseElapsedMs: 25,
      tokens: { input: 7, output: 3, total: 10, cache_read: 0, cache_creation: 0 },
      cost_usd: 0.01,
      model: 'claude-sonnet-4-6',
      evaluation: {
        phaseId: caseDef.phaseId,
        validators: [{ name: 'validator_ok', ok: true, failures: [] }],
        quantitative: null,
        artifact_paths: ['drafts/example.md'],
        notes: [],
      },
      guardrails: [],
      judge: null,
      error: null,
    }))

    const report = buildOrchestratorReport({
      caseDefs,
      payloads,
      startedAt: '2026-04-24T00:00:00.000Z',
      endedAt: '2026-04-24T00:00:25.000Z',
      env: { SUBAGENT_RUNTIME: 'claude', PARALLEL_DISPATCH_THRESHOLD_MS: '5' },
      dispatchTimes: {
        [caseDefs[0].id]: 100,
        [caseDefs[1].id]: 108,
      },
    })

    expect(report.aggregate.authoritative).toBe(true)
    expect(report.aggregate.eval_model).toBe('claude-sonnet-4-6')
    expect(report.aggregate.eval_model_source).toBe('observed-runtime')
    expect(report.aggregate.dispatch_spread_ms).toBe(8)
    expect(report.aggregate.dispatch_serial_warning).toBe(true)
    expect(report.aggregate.suite_breakdown).toMatchObject({
      non_user_facing: { count: 1 },
      user_facing: { count: 1 },
    })
  })
})
