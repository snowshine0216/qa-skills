import { spawnSync } from 'node:child_process'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { allocIsolatedRunDir, cleanupRunDir } from '../../../../lib/eval-harness/isolation.mjs'
import { runCase } from '../../../../lib/eval-harness/runCase.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PHASE_CLI = 'scripts/lib/runPhase.mjs'
const PHASE_TIMEOUT_MS = 5 * 60 * 1000
const AGENT_WAIT_TIMEOUT_MS = 30 * 60 * 1000

function zeroTokens() {
  return {
    input: 0,
    output: 0,
    total: 0,
    cache_read: 0,
    cache_creation: 0,
  }
}

function buildExecutionResult(overrides = {}) {
  return {
    ok: false,
    durationMs: null,
    tokens: zeroTokens(),
    cost_usd: 0,
    model: null,
    producedArtifacts: [],
    error: null,
    ...overrides,
  }
}

function buildFallbackEvaluation(phaseId, error) {
  return {
    phaseId,
    validators: [],
    quantitative: null,
    artifact_paths: [],
    notes: [error ? `phase execution failed: ${error}` : 'phase execution failed: unknown error'],
  }
}

function normalizeEvaluation(phaseId, evaluation, error = null) {
  if (!evaluation) return buildFallbackEvaluation(phaseId, error)
  return {
    phaseId,
    validators: evaluation.validators ?? [],
    quantitative: evaluation.quantitative ?? null,
    artifact_paths: evaluation.artifact_paths ?? [],
    notes: evaluation.notes ?? [],
  }
}

async function resolveManifestOutputFile(manifestPath) {
  try {
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    return manifest.requests?.[0]?.openclaw?.args?.output_file ?? null
  } catch {
    return null
  }
}

async function waitForOutputFile(filePath, timeoutMs = AGENT_WAIT_TIMEOUT_MS) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const info = await stat(filePath)
      if (info.size > 0) return
    } catch {}
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 3000))
  }
  throw new Error(`Timeout (${timeoutMs / 1000}s) waiting for agent output: ${filePath}`)
}

function spawnPhaseOnce({ phaseId, featureId, runDir, env = {}, skillRoot = SKILL_ROOT }) {
  const result = spawnSync(
    process.execPath,
    [PHASE_CLI, phaseId, featureId, runDir, ...(phaseId === 'phase7' ? ['--dry-run'] : [])],
    {
      cwd: skillRoot,
      timeout: PHASE_TIMEOUT_MS,
      env: { ...process.env, ...env, SPAWN_BRIDGE: 'orchestrator' },
      encoding: 'utf8',
    },
  )

  const stdout = result.stdout || ''
  const stderr = result.stderr || ''
  const manifestLine = stdout.split('\n').find((line) => line.startsWith('SPAWN_MANIFEST:'))
  const manifestPath = manifestLine ? manifestLine.slice('SPAWN_MANIFEST:'.length).trim() : null

  if (result.error) {
    return { started: false, ok: false, manifestPath: null, stdout, stderr, error: result.error.message }
  }
  if (result.signal) {
    return { started: true, ok: false, manifestPath: null, stdout, stderr, error: `Killed by signal ${result.signal} (timeout?)` }
  }
  if (manifestPath) {
    return { started: true, ok: false, manifestPath, stdout, stderr, error: null }
  }
  if (result.status !== 0) {
    return {
      started: true,
      ok: false,
      manifestPath: null,
      stdout,
      stderr,
      error: `Phase ${phaseId} failed (exit ${result.status}): ${stderr.trim().slice(-300)}`,
    }
  }
  return { started: true, ok: true, manifestPath: null, stdout, stderr, error: null }
}

async function defaultExecutePhase({ phaseId, featureId, runDir, env = {}, skillRoot = SKILL_ROOT }) {
  const startedAt = Date.now()
  let result = spawnPhaseOnce({ phaseId, featureId, runDir, env, skillRoot })
  if (!result.started) return buildExecutionResult({ error: result.error })

  if (result.manifestPath) {
    const outputFile = await resolveManifestOutputFile(result.manifestPath)
    if (!outputFile) {
      return buildExecutionResult({
        durationMs: Date.now() - startedAt,
        error: `Cannot read output_file from manifest: ${result.manifestPath}`,
      })
    }
    try {
      await waitForOutputFile(outputFile)
    } catch (error) {
      return buildExecutionResult({
        durationMs: Date.now() - startedAt,
        error: error?.message || String(error),
      })
    }
    result = spawnPhaseOnce({ phaseId, featureId, runDir, env, skillRoot })
    if (!result.started) {
      return buildExecutionResult({
        durationMs: Date.now() - startedAt,
        error: result.error,
      })
    }
  }

  return buildExecutionResult({
    ok: result.ok,
    durationMs: Date.now() - startedAt,
    error: result.error,
  })
}

async function defaultLoadAdapter() {
  const { adapter } = await import('../../benchmarks/qa-plan-v2/adapter.mjs')
  return adapter
}

async function writeUsageSidecar(runDir, caseId, tokens, costUsd, model, durationMs) {
  const agentUsageDir = join(runDir, '.agent_usage')
  await mkdir(agentUsageDir, { recursive: true })
  const ts = Date.now()
  const sidecar = { caseId, timestamp: ts, tokens, cost_usd: costUsd, model, durationMs }
  await writeFile(join(agentUsageDir, `${caseId}_${ts}.json`), JSON.stringify(sidecar, null, 2) + '\n', 'utf8')

  const reportPath = join(runDir, 'cost_report.json')
  let report = { cases: [], totals: { input: 0, output: 0, total: 0, cache_read: 0, cache_creation: 0, cost_usd: 0 } }
  try {
    const existing = JSON.parse(await readFile(reportPath, 'utf8'))
    if (Array.isArray(existing.cases) && existing.totals) report = existing
  } catch { /* start fresh */ }

  report.cases.push(sidecar)
  for (const key of ['input', 'output', 'total', 'cache_read', 'cache_creation']) {
    report.totals[key] += tokens?.[key] ?? 0
  }
  report.totals.cost_usd += costUsd ?? 0
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8')
}

function buildCaseResultPayload(caseDef, report, caseElapsedMs) {
  const stage = report.stages?.[0]
  const phaseId = report.phaseId ?? stage?.evaluation?.phaseId ?? caseDef.phaseId
  return {
    caseId: report.caseId ?? caseDef.id,
    featureId: report.featureId ?? caseDef.featureId ?? caseDef.id,
    phaseId,
    ok: report.verdict === 'pass',
    durationMs: stage?.durationMs ?? null,
    caseElapsedMs,
    tokens: stage?.tokens ?? zeroTokens(),
    cost_usd: typeof stage?.cost_usd === 'number' ? stage.cost_usd : 0,
    model: stage?.model ?? null,
    evaluation: normalizeEvaluation(phaseId, stage?.evaluation, report.error ?? null),
    guardrails: stage?.guardrails ?? [],
    judge: stage?.judge ?? null,
    error: report.verdict === 'error' ? (report.error ?? 'runCase failed') : null,
  }
}

export async function runEvalPhase({ phaseId, featureId, runDir, env = {}, executePhase = defaultExecutePhase }) {
  try {
    return buildExecutionResult(await executePhase({ phaseId, featureId, runDir, env }))
  } catch (error) {
    return buildExecutionResult({ error: error?.message || String(error) })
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
    const resultPath = join(outputRoot, runId, caseDef.id, 'result.json')
    await mkdir(dirname(resultPath), { recursive: true })
    await writeFile(resultPath, JSON.stringify(payload, null, 2) + '\n', 'utf8')
    if ((env.EVAL_USAGE_TRACKING || process.env.EVAL_USAGE_TRACKING) === '1') {
      await writeUsageSidecar(runDir, payload.caseId, payload.tokens, payload.cost_usd, payload.model, payload.durationMs)
    }
    return { runDir, resultPath, payload }
  } catch (error) {
    const payload = {
      caseId: caseDef.id,
      featureId: caseDef.featureId ?? caseDef.id,
      phaseId: caseDef.phaseId,
      ok: false,
      durationMs: null,
      caseElapsedMs: Date.now() - caseStartedAt,
      tokens: zeroTokens(),
      cost_usd: 0,
      model: null,
      evaluation: buildFallbackEvaluation(caseDef.phaseId, error?.message || String(error)),
      guardrails: [],
      judge: null,
      error: error?.message || String(error),
    }
    const resultPath = join(outputRoot, runId, caseDef.id, 'result.json')
    await mkdir(dirname(resultPath), { recursive: true })
    await writeFile(resultPath, JSON.stringify(payload, null, 2) + '\n', 'utf8')
    return { runDir, resultPath, payload }
  } finally {
    if (cleanup && runDir) await cleanupRunDir(runDir)
  }
}
