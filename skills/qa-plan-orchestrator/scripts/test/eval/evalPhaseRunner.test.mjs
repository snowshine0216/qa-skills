import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it, expect, afterEach } from 'vitest'
import { runEvalPhase, runEvalPhaseCase } from '../../lib/eval/evalPhaseRunner.mjs'

function zeroTokens() {
  return {
    input: 0,
    output: 0,
    total: 0,
    cache_read: 0,
    cache_creation: 0,
  }
}

const tempDirs = []

function makeTempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true })
  }
})

describe('runEvalPhase', () => {
  it('executes exactly one phase and returns structured execution output', async () => {
    const runDir = makeTempDir('eval-phase-run-')
    const executePhase = async ({ phaseId, featureId, runDir: receivedRunDir }) => {
      expect(phaseId).toBe('phase6')
      expect(featureId).toBe('BCFR-3801')
      expect(receivedRunDir).toBe(runDir)
      return {
        ok: true,
        durationMs: 42,
        tokens: {
          input: 12,
          output: 5,
          total: 17,
          cache_read: 3,
          cache_creation: 1,
        },
        cost_usd: 0.125,
        model: 'claude-sonnet-4-6',
        producedArtifacts: ['drafts/qa_plan_phase6_r1.md'],
      }
    }

    const result = await runEvalPhase({
      phaseId: 'phase6',
      featureId: 'BCFR-3801',
      runDir,
      executePhase,
    })

    expect(result).toEqual({
      ok: true,
      durationMs: 42,
      tokens: {
        input: 12,
        output: 5,
        total: 17,
        cache_read: 3,
        cache_creation: 1,
      },
      cost_usd: 0.125,
      model: 'claude-sonnet-4-6',
      producedArtifacts: ['drafts/qa_plan_phase6_r1.md'],
      error: null,
    })
  })

  it('captures thrown execution errors as structured failures', async () => {
    const result = await runEvalPhase({
      phaseId: 'phase7',
      featureId: 'BCIN-976',
      runDir: makeTempDir('eval-phase-run-error-'),
      executePhase: async () => {
        throw new Error('agent output never arrived')
      },
    })

    expect(result).toEqual({
      ok: false,
      durationMs: null,
      tokens: zeroTokens(),
      cost_usd: 0,
      model: null,
      producedArtifacts: [],
      error: 'agent output never arrived',
    })
  })
})

describe('runEvalPhaseCase', () => {
  it('allocates an isolated run dir and writes exactly one result.json', async () => {
    const runRoot = makeTempDir('eval-phase-case-run-')
    const outputRoot = makeTempDir('eval-phase-case-output-')
    const fixtureDir = join(makeTempDir('eval-phase-case-fixture-'), 'input')
    mkdirSync(join(fixtureDir, 'context'), { recursive: true })
    writeFileSync(join(fixtureDir, 'context', 'seed.md'), '# seed\n', 'utf8')

    const caseDef = {
      id: 'BCFR-3801-phase3',
      featureId: 'BCFR-3801',
      phaseId: 'phase3',
      fixture: fixtureDir,
      expectedDir: join(makeTempDir('eval-phase-case-expected-'), 'expected'),
    }

    const outcome = await runEvalPhaseCase({
      caseDef,
      runRoot,
      runId: 'run-1',
      outputRoot,
      cleanup: false,
      loadAdapter: async () => ({ name: 'qa-plan-orchestrator' }),
      runCaseFn: async (_adapter, receivedCaseDef, { runDir }) => {
        expect(receivedCaseDef).toEqual(caseDef)
        expect(readFileSync(join(runDir, 'context', 'seed.md'), 'utf8')).toBe('# seed\n')
        return {
          caseId: caseDef.id,
          featureId: caseDef.featureId,
          phaseId: caseDef.phaseId,
          verdict: 'pass',
          stages: [{
            stageId: 'phase_under_test',
            ok: true,
            durationMs: 24,
            tokens: {
              input: 10,
              output: 4,
              total: 14,
              cache_read: 2,
              cache_creation: 0,
            },
            cost_usd: 0.031,
            model: 'claude-sonnet-4-6',
            evaluation: {
              phaseId: caseDef.phaseId,
              validators: [{ name: 'ledger_exists', ok: true, failures: [] }],
              quantitative: null,
              artifact_paths: ['context/coverage_ledger_BCFR-3801.md'],
              notes: [],
            },
            guardrails: [{ id: 'no_defect_issues_in_context', ok: true }],
            judge: null,
          }],
        }
      },
    })

    expect(outcome.resultPath).toBe(join(outputRoot, 'run-1', caseDef.id, 'result.json'))

    const payload = JSON.parse(readFileSync(outcome.resultPath, 'utf8'))
    expect(payload.caseId).toBe('BCFR-3801-phase3')
    expect(payload.featureId).toBe('BCFR-3801')
    expect(payload.phaseId).toBe('phase3')
    expect(payload.ok).toBe(true)
    expect(payload.durationMs).toBe(24)
    expect(payload.caseElapsedMs).toBeGreaterThanOrEqual(0)
    expect(payload.tokens).toEqual({
      input: 10,
      output: 4,
      total: 14,
      cache_read: 2,
      cache_creation: 0,
    })
    expect(payload.cost_usd).toBeCloseTo(0.031, 10)
    expect(payload.model).toBe('claude-sonnet-4-6')
    expect(payload.evaluation.phaseId).toBe('phase3')
    expect(payload.guardrails).toEqual([{ id: 'no_defect_issues_in_context', ok: true }])
    expect(payload.judge).toBeNull()
    expect(payload.error).toBeNull()
  })

  it('writes a failure result when runCase throws before a stage result exists', async () => {
    const runRoot = makeTempDir('eval-phase-case-error-run-')
    const outputRoot = makeTempDir('eval-phase-case-error-output-')
    const fixtureDir = makeTempDir('eval-phase-case-error-fixture-')

    const caseDef = {
      id: 'BCIN-976-phase6',
      featureId: 'BCIN-976',
      phaseId: 'phase6',
      fixture: fixtureDir,
      expectedDir: join(makeTempDir('eval-phase-case-error-expected-'), 'expected'),
    }

    await runEvalPhaseCase({
      caseDef,
      runRoot,
      runId: 'run-2',
      outputRoot,
      cleanup: true,
      loadAdapter: async () => ({ name: 'qa-plan-orchestrator' }),
      runCaseFn: async () => {
        throw new Error('phase runner crashed')
      },
    })

    const payload = JSON.parse(readFileSync(join(outputRoot, 'run-2', caseDef.id, 'result.json'), 'utf8'))
    expect(payload.ok).toBe(false)
    expect(payload.durationMs).toBeNull()
    expect(payload.tokens).toEqual(zeroTokens())
    expect(payload.evaluation).toEqual({
      phaseId: 'phase6',
      validators: [],
      quantitative: null,
      artifact_paths: [],
      notes: ['phase execution failed: phase runner crashed'],
    })
    expect(payload.error).toBe('phase runner crashed')
  })
})

describe('runEvalPhaseCase EVAL_USAGE_TRACKING', () => {
  it('writes a .agent_usage sidecar and cost_report.json when EVAL_USAGE_TRACKING=1', async () => {
    const runRoot = makeTempDir('eval-usage-run-')
    const outputRoot = makeTempDir('eval-usage-output-')
    const fixtureDir = join(makeTempDir('eval-usage-fixture-'), 'input')
    mkdirSync(join(fixtureDir, 'context'), { recursive: true })
    writeFileSync(join(fixtureDir, 'context', 'seed.md'), '# seed\n', 'utf8')

    const caseDef = {
      id: 'BCFR-3801-phase3',
      featureId: 'BCFR-3801',
      phaseId: 'phase3',
      fixture: fixtureDir,
      expectedDir: join(makeTempDir('eval-usage-expected-'), 'expected'),
    }

    const outcome = await runEvalPhaseCase({
      caseDef,
      runRoot,
      runId: 'run-usage',
      outputRoot,
      env: { EVAL_USAGE_TRACKING: '1' },
      cleanup: false,
      loadAdapter: async () => ({ name: 'qa-plan-orchestrator' }),
      runCaseFn: async () => ({
        caseId: caseDef.id,
        featureId: caseDef.featureId,
        phaseId: caseDef.phaseId,
        verdict: 'pass',
        stages: [{
          stageId: 'phase_under_test',
          ok: true,
          durationMs: 10,
          tokens: { input: 5, output: 3, total: 8, cache_read: 0, cache_creation: 0 },
          cost_usd: 0.01,
          model: 'claude-sonnet-4-6',
          evaluation: { phaseId: caseDef.phaseId, validators: [], quantitative: null, artifact_paths: [], notes: [] },
          guardrails: [],
          judge: null,
        }],
      }),
    })

    const { runDir } = outcome
    const agentUsageDir = join(runDir, '.agent_usage')
    const { readdirSync } = await import('node:fs')
    const sidecars = readdirSync(agentUsageDir)
    expect(sidecars.length).toBe(1)
    expect(sidecars[0]).toMatch(/^BCFR-3801-phase3_\d+\.json$/)

    const sidecar = JSON.parse(readFileSync(join(agentUsageDir, sidecars[0]), 'utf8'))
    expect(sidecar.caseId).toBe('BCFR-3801-phase3')
    expect(sidecar.tokens).toEqual({ input: 5, output: 3, total: 8, cache_read: 0, cache_creation: 0 })
    expect(sidecar.cost_usd).toBeCloseTo(0.01)

    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.cases).toHaveLength(1)
    expect(report.totals.input).toBe(5)
    expect(report.totals.cost_usd).toBeCloseTo(0.01)
  })

  it('does not write .agent_usage files when EVAL_USAGE_TRACKING is not set', async () => {
    const runRoot = makeTempDir('eval-no-usage-run-')
    const outputRoot = makeTempDir('eval-no-usage-output-')
    const fixtureDir = join(makeTempDir('eval-no-usage-fixture-'), 'input')
    mkdirSync(join(fixtureDir, 'context'), { recursive: true })
    writeFileSync(join(fixtureDir, 'context', 'seed.md'), '# seed\n', 'utf8')

    const caseDef = {
      id: 'BCFR-3801-phase3',
      featureId: 'BCFR-3801',
      phaseId: 'phase3',
      fixture: fixtureDir,
      expectedDir: join(makeTempDir('eval-no-usage-expected-'), 'expected'),
    }

    const outcome = await runEvalPhaseCase({
      caseDef,
      runRoot,
      runId: 'run-no-usage',
      outputRoot,
      cleanup: false,
      loadAdapter: async () => ({ name: 'qa-plan-orchestrator' }),
      runCaseFn: async () => ({
        caseId: caseDef.id,
        featureId: caseDef.featureId,
        phaseId: caseDef.phaseId,
        verdict: 'pass',
        stages: [{
          stageId: 'phase_under_test',
          ok: true,
          durationMs: 5,
          tokens: { input: 2, output: 1, total: 3, cache_read: 0, cache_creation: 0 },
          cost_usd: 0.005,
          model: 'claude-sonnet-4-6',
          evaluation: { phaseId: caseDef.phaseId, validators: [], quantitative: null, artifact_paths: [], notes: [] },
          guardrails: [],
          judge: null,
        }],
      }),
    })

    const { existsSync } = await import('node:fs')
    expect(existsSync(join(outcome.runDir, '.agent_usage'))).toBe(false)
    expect(existsSync(join(outcome.runDir, 'cost_report.json'))).toBe(false)
  })
})
