// Eval-case orchestration entrypoint (Batch 4 decomposition). The subprocess execution and
// result/payload-shaping concerns now live in focused leaves:
//   - evalPhaseSubprocess.mjs — runs runPhase.mjs for one phase and handles the
//     spawn-manifest wait/retry protocol
//   - evalPhaseResult.mjs     — execution-result/case-payload shaping + usage sidecar writes
// This file keeps the two public entrypoints (runEvalPhase, runEvalPhaseCase) plus the
// isolated-run-dir allocation/cleanup they orchestrate.
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { allocIsolatedRunDir, cleanupRunDir } from '../../../../../lib/eval-harness/isolation.mjs'
import { runCase } from '../../../../../lib/eval-harness/runCase.mjs'
import { defaultExecutePhase } from './evalPhaseSubprocess.mjs'
import {
  buildExecutionResult,
  buildFallbackEvaluation,
  buildCaseResultPayload,
  writeUsageSidecar,
  zeroTokens,
} from './evalPhaseResult.mjs'

async function defaultLoadAdapter() {
  const { adapter } = await import('../../../benchmarks/qa-plan-v2/adapter.mjs')
  return adapter
}

export async function runEvalPhase({ phaseId, featureId, runDir, env = {}, executePhase = defaultExecutePhase }) {
  try {
    return buildExecutionResult(await executePhase({ phaseId, featureId, runDir, env }))
  } catch (error) {
    return buildExecutionResult({ error: error?.message || String(error) })
  }
}

async function writeCaseResult(outputRoot, runId, caseId, payload) {
  const resultPath = join(outputRoot, runId, caseId, 'result.json')
  await mkdir(dirname(resultPath), { recursive: true })
  await writeFile(resultPath, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  return resultPath
}

function buildErrorCasePayload(caseDef, error, caseElapsedMs) {
  return {
    caseId: caseDef.id,
    featureId: caseDef.featureId ?? caseDef.id,
    phaseId: caseDef.phaseId,
    ok: false,
    durationMs: null,
    caseElapsedMs,
    tokens: zeroTokens(),
    cost_usd: 0,
    model: null,
    evaluation: buildFallbackEvaluation(caseDef.phaseId, error?.message || String(error)),
    guardrails: [],
    judge: null,
    error: error?.message || String(error),
  }
}

export async function runEvalPhaseCase({
  caseDef,
  runRoot,
  runId,
  outputRoot,
  env = {},
  cleanup = false,
  judgeMode = env.ENABLE_LLM_GRADER === 'true' ? 'dispatch' : 'stub',
  loadAdapter = defaultLoadAdapter,
  runCaseFn = runCase,
} = {}) {
  if (!caseDef?.id) throw new Error('runEvalPhaseCase: caseDef.id is required')
  if (!runRoot) throw new Error('runEvalPhaseCase: runRoot is required')
  if (!runId) throw new Error('runEvalPhaseCase: runId is required')
  if (!outputRoot) throw new Error('runEvalPhaseCase: outputRoot is required')

  const caseStartedAt = Date.now()
  let runDir = null

  try {
    const adapter = await loadAdapter()
    runDir = await allocIsolatedRunDir({
      root: runRoot,
      adapter: adapter.name,
      runId,
      caseId: caseDef.id,
      fixtureDir: caseDef.fixture,
    })
    const report = await runCaseFn(adapter, caseDef, {
      runDir,
      fixtureDir: caseDef.fixture,
      judgeMode,
      env,
    })
    const payload = buildCaseResultPayload(caseDef, report, Date.now() - caseStartedAt)
    const resultPath = await writeCaseResult(outputRoot, runId, caseDef.id, payload)
    if ((env.EVAL_USAGE_TRACKING || process.env.EVAL_USAGE_TRACKING) === '1') {
      await writeUsageSidecar(runDir, payload.caseId, payload.tokens, payload.cost_usd, payload.model, payload.durationMs)
    }
    return { runDir, resultPath, payload }
  } catch (error) {
    const payload = buildErrorCasePayload(caseDef, error, Date.now() - caseStartedAt)
    const resultPath = await writeCaseResult(outputRoot, runId, caseDef.id, payload)
    return { runDir, resultPath, payload }
  } finally {
    if (cleanup && runDir) await cleanupRunDir(runDir)
  }
}
