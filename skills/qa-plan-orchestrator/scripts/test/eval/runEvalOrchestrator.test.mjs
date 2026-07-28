import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { buildLegacyArgv, dispatchCases, resolveEvalAuthority, runEvalOrchestratorCli } from '../../run-eval-orchestrator.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'

describe('run-eval-orchestrator helpers', () => {
  it('resolves relative legacy runner paths from the original invocation cwd', () => {
    const args = buildLegacyArgv(
      ['--validators-only', '--run-dir', 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCIN-7289/expected'],
      '/tmp/legacy-cases.json',
      '/repo',
    )

    expect(args).toEqual([
      '--validators-only',
      '--run-dir',
      '/repo/skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCIN-7289/expected',
      '--cases',
      '/tmp/legacy-cases.json',
    ])
  })

  it('resolves relative --case (singular) path from invocationCwd', () => {
    const args = buildLegacyArgv(
      ['--case', 'benchmarks/qa-plan-v2/fixtures/BCIN-7289/expected'],
      '/tmp/legacy-cases.json',
      '/repo',
    )
    expect(args).toContain('/repo/benchmarks/qa-plan-v2/fixtures/BCIN-7289/expected')
  })

  it('retries after emitting a manifest and waits for case outputs before collecting results', async () => {
    const runAgents = vi.fn()
      .mockRejectedValueOnce(new OrchestratorSpawnSignal('/tmp/orch-manifest.json'))
      .mockResolvedValueOnce([
        {
          agentId: 'case-1',
          outputFile: '/tmp/results/run-1/case-1/result.json',
          status: 'completed',
          output: '{"ok":true}',
        },
      ])

    const waitForOutputFile = vi.fn().mockResolvedValue(undefined)
    const onManifest = vi.fn()

    const result = await dispatchCases(
      [{ id: 'case-1', featureId: 'BCFR-3801', phaseId: 'phase3' }],
      {
        runId: 'run-1',
        resultsRoot: '/tmp/results',
        runsRoot: '/tmp/runs',
        ensureOutputDirsFn: async () => {},
        runAgentsFn: runAgents,
        waitForOutputFileFn: waitForOutputFile,
        onManifest,
        nowFn: () => 123,
      },
    )

    expect(runAgents).toHaveBeenCalledTimes(2)
    expect(onManifest).toHaveBeenCalledWith('/tmp/orch-manifest.json')
    expect(waitForOutputFile).toHaveBeenCalledWith('/tmp/results/run-1/case-1/result.json', expect.any(Number))
    expect(result.dispatchTimes).toEqual({ 'case-1': 123 })
    expect(result.outputs[0].output).toBe('{"ok":true}')
  })

  it('replaces zero-byte result files with timeout sentinels before the second collection pass', async () => {
    const resultsRoot = mkdtempSync(join(tmpdir(), 'qpo-orch-timeout-'))
    const outputFile = join(resultsRoot, 'run-1', 'case-1', 'result.json')
    try {
      const runAgents = vi.fn()
        .mockRejectedValueOnce(new OrchestratorSpawnSignal('/tmp/orch-manifest.json'))
        .mockImplementationOnce(async () => {
          const content = readFileSync(outputFile, 'utf8')
          if (content.trim().length === 0) throw new OrchestratorSpawnSignal('/tmp/orch-manifest.json')
          return [{ agentId: 'case-1', outputFile, status: 'completed', output: content }]
        })

      await dispatchCases(
        [{ id: 'case-1', featureId: 'BCFR-3801', phaseId: 'phase3' }],
        {
          runId: 'run-1',
          resultsRoot,
          runsRoot: '/tmp/runs',
          waitForOutputFileFn: async () => {
            writeFileSync(outputFile, '')
            throw new Error('timeout')
          },
          runAgentsFn: runAgents,
          onManifest: vi.fn(),
          nowFn: () => 200,
        },
      ).then((result) => {
        expect(JSON.parse(result.outputs[0].output)).toMatchObject({
          error: 'timeout',
          caseId: 'case-1',
        })
      })
    } finally {
      rmSync(resultsRoot, { recursive: true, force: true })
    }
  })

  it('delegates explicit legacy case files to the legacy runner instead of treating them as canonical phase cases', async () => {
    const stdout = { write: vi.fn() }
    const stderr = { write: vi.fn() }
    const runLegacyEvalFn = vi.fn().mockResolvedValue(0)

    // Legacy cases lack phaseId/expectedDir — the orchestrator detects this and delegates.
    const legacyCaseDef = { id: 'BCIN-7289', featureId: 'BCIN-7289' }

    const code = await runEvalOrchestratorCli(
      ['--cases', 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/legacy-cases.json'],
      {
        env: { SUBAGENT_RUNTIME: 'copilot' },
        stdout,
        stderr,
        runLegacyEvalFn,
        loadStateFn: async () => null,
        persistStateFn: async () => {},
        clearStateFn: async () => {},
        loadCaseDefsFn: async () => [legacyCaseDef],
      },
    )

    expect(code).toBe(0)
    expect(runLegacyEvalFn).toHaveBeenCalledTimes(1)
    expect(stderr.write).toHaveBeenCalledWith(expect.stringContaining('using legacy eval'))
  })

  it('handles non-JSON agent output gracefully — produces error case rather than crashing', async () => {
    const stdout = { write: vi.fn() }
    const stderr = { write: vi.fn() }
    let capturedReport

    const code = await runEvalOrchestratorCli(['--out', '/tmp/qpo-parse-err-test'], {
      env: { SUBAGENT_RUNTIME: 'copilot' },
      stdout,
      stderr,
      loadStateFn: async () => null,
      persistStateFn: async () => {},
      clearStateFn: async () => {},
      loadCaseDefsFn: async () => ([
        { id: 'BCFR-3801-phase3', featureId: 'BCFR-3801', phaseId: 'phase3', fixture: '/f', expectedDir: '/e', golden: '/g' },
      ]),
      validateCasePathsFn: async () => {},
      writeReportFn: async (report) => {
        capturedReport = report
        return { jsonPath: '/tmp/r.json', mdPath: '/tmp/r.md', htmlPath: '/tmp/r.html' }
      },
      mkdirFn: async () => {},
      dispatchCasesFn: async (caseDefs) => ({
        outputs: [{ agentId: caseDefs[0].id, outputFile: '/tmp/result.json', status: 'completed', output: 'not valid json {{{{' }],
        dispatchTimes: {},
      }),
    })

    expect(code).toBe(0)
    expect(capturedReport.cases[0].error).toBe('output parse failed')
    expect(capturedReport.cases[0].caseId).toBe('BCFR-3801-phase3')
  })

  it('falls back to the legacy eval path when canonical fixtures are unavailable for the default invocation', async () => {
    const stdout = { write: vi.fn() }
    const stderr = { write: vi.fn() }
    const runLegacyEvalFn = vi.fn().mockResolvedValue(0)

    const code = await runEvalOrchestratorCli([], {
      env: { SUBAGENT_RUNTIME: 'copilot' },
      stdout,
      stderr,
      loadStateFn: async () => null,
      persistStateFn: async () => {},
      clearStateFn: async () => {},
      loadCaseDefsFn: async () => ([
        {
          id: 'BCFR-3801-phase3',
          featureId: 'BCFR-3801',
          phaseId: 'phase3',
          fixture: '/missing/input',
          expectedDir: '/missing/expected',
          golden: '/missing/golden.md',
        },
      ]),
      validateCasePathsFn: async () => {
        throw new Error('fixture for BCFR-3801-phase3 not found: /missing/input')
      },
      runLegacyEvalFn,
    })

    expect(code).toBe(0)
    expect(runLegacyEvalFn).toHaveBeenCalledTimes(1)
    expect(stderr.write).toHaveBeenCalledWith(expect.stringContaining('falling back to legacy eval'))
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// resolveEvalAuthority — all 4 branches
// ─────────────────────────────────────────────────────────────────────────────

describe('resolveEvalAuthority', () => {
  it('env-override: returns override model and marks authoritative=false when runtime is copilot', () => {
    const result = resolveEvalAuthority(
      { SUBAGENT_RUNTIME: 'copilot', EVAL_MODEL: 'claude-opus-4-7' },
      { configuredEvalModel: 'claude-sonnet-4-6', settledModels: [] },
    )
    expect(result).toEqual({
      authoritative: false,
      eval_model: 'claude-opus-4-7',
      eval_model_source: 'env-override',
    })
  })

  it('env-override: marks authoritative=true when runtime is claude and EVAL_MODEL is set', () => {
    const result = resolveEvalAuthority(
      { SUBAGENT_RUNTIME: 'claude', EVAL_MODEL: 'claude-haiku-4-5' },
      {},
    )
    expect(result).toEqual({
      authoritative: true,
      eval_model: 'claude-haiku-4-5',
      eval_model_source: 'env-override',
    })
  })

  it('copilot runtime: returns configured-only model and is not authoritative', () => {
    const result = resolveEvalAuthority(
      { SUBAGENT_RUNTIME: 'copilot' },
      { configuredEvalModel: 'claude-sonnet-4-6', settledModels: [] },
    )
    expect(result).toEqual({
      authoritative: false,
      eval_model: 'claude-sonnet-4-6',
      eval_model_source: 'configured-only',
    })
  })

  it('claude runtime with observed model: returns first non-empty settled model and is authoritative', () => {
    const result = resolveEvalAuthority(
      { SUBAGENT_RUNTIME: 'claude' },
      { configuredEvalModel: null, settledModels: ['', 'claude-opus-4-7', 'claude-sonnet-4-6'] },
    )
    expect(result).toEqual({
      authoritative: true,
      eval_model: 'claude-opus-4-7',
      eval_model_source: 'observed-runtime',
    })
  })

  it('claude runtime with no settled models: returns unknown source and null model', () => {
    const result = resolveEvalAuthority(
      { SUBAGENT_RUNTIME: 'claude' },
      { configuredEvalModel: null, settledModels: [] },
    )
    expect(result).toEqual({
      authoritative: true,
      eval_model: null,
      eval_model_source: 'unknown',
    })
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
// Standalone invocation — the hard guard is retired
// ─────────────────────────────────────────────────────────────────────────────

describe('runEvalOrchestratorCli — no dispatch-mode gate', () => {
  // The guard rejected a bare `node` invocation because an inline dispatch
  // fallback would have run every case serially. That fallback is gone
  // (CLAUDE.md "Spawn Bridge"), so an empty environment must no longer be a
  // reason to refuse — and --help in particular must be reachable.
  it('serves --help with an empty environment instead of refusing', async () => {
    const stderr = { write: vi.fn() }
    const stdout = { write: vi.fn() }
    const code = await runEvalOrchestratorCli(['--help'], { env: {}, stderr, stdout })
    expect(code).toBe(0)
    expect(stderr.write).not.toHaveBeenCalled()
    expect(stdout.write.mock.calls.map(([m]) => m).join('')).toContain('Usage:')
  })

  it('serves --help identically under the Copilot runtime', async () => {
    const stderr = { write: vi.fn() }
    const code = await runEvalOrchestratorCli(['--help'], {
      env: { SUBAGENT_RUNTIME: 'copilot' }, stderr, stdout: { write: vi.fn() },
    })
    expect(code).toBe(0)
    expect(stderr.write).not.toHaveBeenCalled()
  })
})
