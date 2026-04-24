#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { aggregateBatchMetrics, aggregateCaseMetrics } from '../../../lib/eval-harness/metrics.mjs'
import { writeReport } from '../../../lib/eval-harness/reporter.mjs'
import { buildPhaseCases } from '../benchmarks/qa-plan-v2/lib/phaseMatrix.mjs'
import { runSourceFamilyAgents, OrchestratorSpawnSignal } from './lib/spawnAgents.mjs'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(MODULE_DIR, '..')
const REPO_ROOT = resolve(SKILL_ROOT, '..', '..')
const DEFAULT_RESULTS_ROOT = join(REPO_ROOT, 'output', 'eval-harness', 'qa-plan-orchestrator')
const DEFAULT_RUNS_ROOT = join(DEFAULT_RESULTS_ROOT, '_isolated-runs')
const CASE_RUNNER_AGENT_NAME = 'qa-plan-eval-case-runner'
const DEFAULT_PARALLEL_DISPATCH_THRESHOLD_MS = 2000
const DEFAULT_AGENT_WAIT_TIMEOUT_MS = 30 * 60 * 1000
const STATE_FILE = '.orchestrator-state.json'
const CASE_STAGE_ID = 'phase_under_test'
const CASE_RUNNER_AGENT_PATH = join(REPO_ROOT, '.github', 'agents', `${CASE_RUNNER_AGENT_NAME}.agent.md`)
const LEGACY_EVAL_PATH = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'run-eval.mjs')
const LEGACY_CASES_PATH = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'legacy-cases.json')

const HELP_TEXT = `Usage: node skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs [options]

Options:
  --case <case-id>            Run a single canonical phase case
  --cases <path>              Load case definitions from a JSON file
  --out <dir>                 Output root (default: output/eval-harness/qa-plan-orchestrator)
  --run-id <id>               Reuse a specific orchestrator run id
  --help                      Show this help

Notes:
  - This command expects SPAWN_BRIDGE=orchestrator so the case fan-out goes through
    the spawn-manifest bridge.
  - SUBAGENT_RUNTIME=claude is authoritative; SUBAGENT_RUNTIME=copilot is smoke-only.
`

function nowRunId() {
  return `run-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`
}

function isPresentString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function zeroTokens() {
  return {
    input: 0,
    output: 0,
    total: 0,
    cache_read: 0,
    cache_creation: 0,
  }
}

function stripJsonFences(text) {
  return String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
}

function parseArgs(argv = process.argv.slice(2)) {
  const args = {}
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      args.help = true
      continue
    }
    if (arg === '--case') {
      args.case = argv[index + 1]
      index += 1
      continue
    }
    if (arg === '--cases') {
      args.cases = argv[index + 1]
      index += 1
      continue
    }
    if (arg === '--out') {
      args.out = argv[index + 1]
      index += 1
      continue
    }
    if (arg === '--run-id') {
      args.runId = argv[index + 1]
      index += 1
      continue
    }
    throw new Error(`Unknown option: ${arg}`)
  }
  return args
}

function usesLegacyOnlyOptions(argv = []) {
  return argv.includes('--dry-run') || argv.includes('--allow-stale') || argv.includes('--validators-only') || argv.includes('--run-dir')
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

async function readOptionalJson(path) {
  try {
    return await readJson(path)
  } catch {
    return null
  }
}

function resolveCaseDef(caseDef) {
  return {
    ...caseDef,
    ...(isPresentString(caseDef.fixture) ? { fixture: resolve(REPO_ROOT, caseDef.fixture) } : {}),
    ...(isPresentString(caseDef.expectedDir) ? { expectedDir: resolve(REPO_ROOT, caseDef.expectedDir) } : {}),
    ...(isPresentString(caseDef.golden) ? { golden: resolve(REPO_ROOT, caseDef.golden) } : {}),
  }
}

async function assertNonEmptyDirectory(path, label) {
  let info
  try {
    info = await stat(path)
  } catch {
    throw new Error(`${label} not found: ${path}`)
  }
  if (!info.isDirectory()) throw new Error(`${label} is not a directory: ${path}`)
  const entries = await readdir(path)
  if (entries.length === 0) throw new Error(`${label} is empty: ${path}`)
}

async function assertNonEmptyFile(path, label) {
  let info
  try {
    info = await stat(path)
  } catch {
    throw new Error(`${label} not found: ${path}`)
  }
  if (!info.isFile()) throw new Error(`${label} is not a file: ${path}`)
  if (info.size === 0) throw new Error(`${label} is empty: ${path}`)
}

async function validateCasePaths(caseDefs) {
  for (const caseDef of caseDefs) {
    await assertNonEmptyDirectory(caseDef.fixture, `fixture for ${caseDef.id}`)
    await assertNonEmptyDirectory(caseDef.expectedDir, `expectedDir for ${caseDef.id}`)
    if (caseDef.golden) {
      await assertNonEmptyFile(caseDef.golden, `golden for ${caseDef.id}`)
    }
  }
}

async function loadCaseDefs(args = {}, { invocationCwd = process.cwd() } = {}) {
  const loaded = args.cases
    ? await readJson(resolve(invocationCwd, args.cases)).then((raw) => Array.isArray(raw) ? raw : raw.cases ?? [])
    : buildPhaseCases()
  const filtered = loaded.filter((caseDef) => !args.case || caseDef.id === args.case)
  if (filtered.length === 0) {
    throw new Error(`No cases found${args.case ? ` matching --case ${args.case}` : ''}`)
  }
  return filtered.map(resolveCaseDef)
}

function isLegacyCaseSet(caseDefs = []) {
  return caseDefs.some((caseDef) => !isPresentString(caseDef.phaseId) || !isPresentString(caseDef.expectedDir))
}

async function loadLegacyCaseIds(legacyCasesPath = LEGACY_CASES_PATH) {
  const raw = await readJson(legacyCasesPath)
  const cases = Array.isArray(raw) ? raw : raw.cases ?? []
  return cases
    .map((caseDef) => caseDef.id ?? caseDef.feature_id)
    .filter((caseId) => isPresentString(caseId))
}

function buildCaseRunnerPrompt(caseDef, { runId, resultsRoot, runsRoot }) {
  const payload = JSON.stringify(caseDef, null, 2)
  return `You are running one phase-matrix eval case for the qa-plan-orchestrator benchmark.

Case:
- caseId:    ${caseDef.id}
- featureId: ${caseDef.featureId}
- phaseId:   ${caseDef.phaseId}
- runId:     ${runId}
- fixture:   ${caseDef.fixture}

Run this from repo root: ${REPO_ROOT}

Use this exact command and output ONLY the JSON payload it prints:
node --input-type=module <<'EOF'
import { runEvalPhaseCase } from './skills/qa-plan-orchestrator/scripts/lib/evalPhaseRunner.mjs'

const caseDef = ${payload}
const outcome = await runEvalPhaseCase({
  caseDef,
  runRoot: ${JSON.stringify(runsRoot)},
  runId: ${JSON.stringify(runId)},
  outputRoot: ${JSON.stringify(resultsRoot)},
  cleanup: false,
  env: process.env,
})

process.stdout.write(JSON.stringify(outcome.payload))
EOF`
}

export function buildCaseRunnerAgents(caseDefs, { runId, resultsRoot = DEFAULT_RESULTS_ROOT, runsRoot = DEFAULT_RUNS_ROOT } = {}) {
  return caseDefs.map((caseDef) => ({
    agentId: caseDef.id,
    agentName: CASE_RUNNER_AGENT_NAME,
    outputFile: join(resultsRoot, runId, caseDef.id, 'result.json'),
    prompt: buildCaseRunnerPrompt(caseDef, { runId, resultsRoot, runsRoot }),
  }))
}

async function ensureAgentOutputDirs(agents) {
  await Promise.all(agents.map((agent) => mkdir(dirname(agent.outputFile), { recursive: true })))
}

async function readConfiguredEvalModel(agentPath = CASE_RUNNER_AGENT_PATH) {
  try {
    const raw = await readFile(agentPath, 'utf8')
    return raw.match(/^model:\s*(.+)$/m)?.[1]?.trim() ?? null
  } catch {
    return null
  }
}

export function resolveEvalAuthority(env = process.env, { configuredEvalModel = null, settledModels = [] } = {}) {
  const runtime = String(env.SUBAGENT_RUNTIME || 'copilot').trim() || 'copilot'
  const override = String(env.EVAL_MODEL || '').trim()
  if (override) {
    return {
      authoritative: runtime === 'claude',
      eval_model: override,
      eval_model_source: 'env-override',
    }
  }
  if (runtime === 'copilot') {
    return {
      authoritative: false,
      eval_model: configuredEvalModel,
      eval_model_source: 'configured-only',
    }
  }
  const observedModel = settledModels.find((model) => isPresentString(model)) ?? null
  return {
    authoritative: runtime === 'claude',
    eval_model: observedModel,
    eval_model_source: observedModel ? 'observed-runtime' : 'unknown',
  }
}

function normalizeEvaluation(payload, phaseId) {
  if (payload?.evaluation) return payload.evaluation
  return {
    phaseId,
    validators: [],
    quantitative: null,
    artifact_paths: [],
    notes: payload?.error ? [payload.error] : [],
  }
}

function buildStageFromPayload(payload, phaseId) {
  const stage = {
    stageId: CASE_STAGE_ID,
    round: 1,
    ok: Boolean(payload?.ok),
    durationMs: payload?.durationMs ?? null,
    guardrails: payload?.guardrails ?? [],
    judge: payload?.judge ?? null,
    evaluation: normalizeEvaluation(payload, phaseId),
    retryable: false,
    maxRounds: 1,
  }
  if (payload?.tokens !== null && payload?.tokens !== undefined) stage.tokens = payload.tokens
  if (payload?.cost_usd !== null && payload?.cost_usd !== undefined) stage.cost_usd = payload.cost_usd
  if (isPresentString(payload?.model)) stage.model = payload.model
  return stage
}

function payloadVerdict(payload) {
  if (payload?.ok) return 'pass'
  return payload?.error ? 'error' : 'fail'
}

function parseCasePayload(output, caseId = 'unknown') {
  try {
    return JSON.parse(stripJsonFences(output))
  } catch {
    return {
      caseId,
      ok: false,
      durationMs: null,
      caseElapsedMs: null,
      tokens: null,
      cost_usd: null,
      model: null,
      evaluation: null,
      guardrails: [],
      judge: null,
      error: 'output parse failed',
    }
  }
}

function buildDispatchStats(dispatchTimes = {}, env = process.env) {
  const threshold = Number(env.PARALLEL_DISPATCH_THRESHOLD_MS || DEFAULT_PARALLEL_DISPATCH_THRESHOLD_MS)
  const numericTimes = Object.values(dispatchTimes).filter((value) => Number.isFinite(value))
  const spread = numericTimes.length > 0 ? Math.max(...numericTimes) - Math.min(...numericTimes) : 0
  return {
    dispatch_spread_ms: spread,
    dispatch_serial_warning: spread >= threshold,
    parallel_dispatch_threshold_ms: threshold,
  }
}

function toCaseReport(caseDef, payload) {
  const stage = buildStageFromPayload(payload, caseDef.phaseId)
  const verdict = payloadVerdict(payload)
  const report = {
    caseId: caseDef.id,
    featureId: caseDef.featureId,
    phaseId: caseDef.phaseId,
    ...(caseDef.suite !== undefined ? { suite: caseDef.suite } : {}),
    verdict,
    stages: [stage],
    gates: { passed: verdict === 'pass', blocking: [] },
    metrics: aggregateCaseMetrics([stage]),
    ...(caseDef.expected_verdict !== undefined ? { regression_match: verdict === caseDef.expected_verdict } : {}),
  }
  if (payload?.error) report.error = payload.error
  return report
}

export function buildOrchestratorReport({
  caseDefs,
  payloads,
  startedAt,
  endedAt,
  runId = nowRunId(),
  env = process.env,
  configuredEvalModel = null,
  settledModels = [],
  dispatchTimes = {},
} = {}) {
  const cases = caseDefs.map((caseDef, index) => toCaseReport(caseDef, payloads[index]))
  const observedModels = settledModels.length > 0
    ? settledModels
    : payloads.map((payload) => payload?.model ?? null)
  const authority = resolveEvalAuthority(env, { configuredEvalModel, settledModels: observedModels })
  const dispatch = buildDispatchStats(dispatchTimes, env)
  const aggregate = {
    authoritative: authority.authoritative,
    eval_model: authority.eval_model,
    eval_model_source: authority.eval_model_source,
    ...dispatch,
    ...aggregateBatchMetrics(cases),
  }
  return {
    adapter: 'qa-plan-orchestrator',
    runId,
    startedAt,
    endedAt,
    cases,
    aggregate,
  }
}

function buildStateSignature({ caseFilter = null, casesPath = null, resultsRoot }) {
  return JSON.stringify({
    caseFilter,
    casesPath,
    resultsRoot,
  })
}

async function loadOrchestratorState(statePath, signature) {
  const state = await readOptionalJson(statePath)
  if (!state) return null
  return state.signature === signature ? state : null
}

async function persistOrchestratorState(statePath, state) {
  await mkdir(dirname(statePath), { recursive: true })
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}

async function clearOrchestratorState(statePath) {
  await rm(statePath, { force: true }).catch(() => {})
}

export function buildDispatchPlan(caseDefs, {
  runId,
  resultsRoot = DEFAULT_RESULTS_ROOT,
  runsRoot = DEFAULT_RUNS_ROOT,
  dispatchTimes = {},
  nowFn = Date.now,
} = {}) {
  const stampedDispatchTimes = { ...dispatchTimes }
  const agents = caseDefs.map((caseDef) => {
    if (!Number.isFinite(stampedDispatchTimes[caseDef.id])) {
      stampedDispatchTimes[caseDef.id] = nowFn()
    }
    return {
      agentId: caseDef.id,
      agentName: CASE_RUNNER_AGENT_NAME,
      outputFile: join(resultsRoot, runId, caseDef.id, 'result.json'),
      prompt: buildCaseRunnerPrompt(caseDef, { runId, resultsRoot, runsRoot }),
    }
  })
  return { agents, dispatchTimes: stampedDispatchTimes }
}

async function waitForOutputFile(outputFile, timeoutMs = DEFAULT_AGENT_WAIT_TIMEOUT_MS) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const info = await stat(outputFile)
      if (info.size > 0) return
    } catch {}
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 3000))
  }
  throw new Error(`Timeout (${timeoutMs / 1000}s) waiting for agent output: ${outputFile}`)
}

function buildTimeoutPayload(caseDef, elapsedMs) {
  return {
    caseId: caseDef.id,
    featureId: caseDef.featureId,
    phaseId: caseDef.phaseId,
    ok: false,
    durationMs: null,
    caseElapsedMs: elapsedMs,
    tokens: null,
    cost_usd: null,
    model: null,
    evaluation: {
      phaseId: caseDef.phaseId,
      validators: [],
      quantitative: null,
      artifact_paths: [],
      notes: ['timeout'],
    },
    guardrails: [],
    judge: null,
    error: 'timeout',
  }
}

async function writeTimeoutPayload(agent, caseDef, dispatchTimes, {
  nowFn = Date.now,
  writeFileFn = writeFile,
  statFn = stat,
} = {}) {
  const elapsedMs = Number.isFinite(dispatchTimes[caseDef.id])
    ? Math.max(0, nowFn() - dispatchTimes[caseDef.id])
    : null
  const payload = buildTimeoutPayload(caseDef, elapsedMs)
  const serializedPayload = JSON.stringify(payload, null, 2)
  try {
    await writeFileFn(agent.outputFile, serializedPayload, { flag: 'wx' })
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    const info = await statFn(agent.outputFile).catch(() => null)
    if (info?.size === 0) {
      await writeFileFn(agent.outputFile, serializedPayload, 'utf8')
    }
  }
}

export async function dispatchCases(caseDefs, {
  runId,
  resultsRoot,
  runsRoot,
  dispatchTimes = {},
  timeoutMs = DEFAULT_AGENT_WAIT_TIMEOUT_MS,
  runAgentsFn = runSourceFamilyAgents,
  ensureOutputDirsFn = ensureAgentOutputDirs,
  waitForOutputFileFn = waitForOutputFile,
  onManifest = () => {},
  nowFn = Date.now,
} = {}) {
  const dispatchPlan = buildDispatchPlan(caseDefs, { runId, resultsRoot, runsRoot, dispatchTimes, nowFn })
  const { agents, dispatchTimes: stampedDispatchTimes } = dispatchPlan
  await ensureOutputDirsFn(agents)

  try {
    return {
      agents,
      outputs: await runAgentsFn(agents),
      dispatchTimes: stampedDispatchTimes,
    }
  } catch (error) {
    if (!(error instanceof OrchestratorSpawnSignal)) throw error
    onManifest(error.manifestPath)
    await Promise.all(agents.map(async (agent, index) => {
      try {
        await waitForOutputFileFn(agent.outputFile, timeoutMs)
      } catch {
        await writeTimeoutPayload(agent, caseDefs[index], stampedDispatchTimes, { nowFn })
      }
    }))
    return {
      agents,
      outputs: await runAgentsFn(agents),
      dispatchTimes: stampedDispatchTimes,
    }
  }
}

export function buildLegacyArgv(argv = [], legacyCasesPath = LEGACY_CASES_PATH, invocationCwd = process.cwd()) {
  const legacyArgs = []
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--case' || arg === '--cases' || arg === '--run-dir') {
      legacyArgs.push(arg)
      if (argv[index + 1]) {
        const value = argv[index + 1]
        const normalizedValue = (arg === '--case' || arg === '--cases' || arg === '--run-dir') && !value.startsWith('/')
          ? resolve(invocationCwd, value)
          : value
        legacyArgs.push(normalizedValue)
        index += 1
      }
      continue
    }
    if (arg === '--dry-run' || arg === '--allow-stale' || arg === '--validators-only') {
      legacyArgs.push(arg)
    }
  }
  if (!legacyArgs.includes('--cases')) {
    legacyArgs.push('--cases', legacyCasesPath)
  }
  return legacyArgs
}

export async function runLegacyEval(argv = [], {
  scriptPath = LEGACY_EVAL_PATH,
  legacyCasesPath = LEGACY_CASES_PATH,
  cwd = SKILL_ROOT,
  invocationCwd = process.cwd(),
  env = process.env,
  spawnFn = spawn,
} = {}) {
  const legacyArgv = buildLegacyArgv(argv, legacyCasesPath, invocationCwd)
  return await new Promise((resolveCode, reject) => {
    const child = spawnFn(process.execPath, [scriptPath, ...legacyArgv], {
      cwd,
      env: { ...process.env, ...env },
      stdio: 'inherit',
    })
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      if (signal) {
        reject(new Error(`legacy eval killed by signal ${signal}`))
        return
      }
      resolveCode(code ?? 1)
    })
  })
}

export function shouldUseLegacyEvalFallback(args = {}, error, legacyCaseIds = []) {
  if (args.cases) return false
  const message = String(error?.message || error || '')
  const missingCanonicalFixtures = /(?:fixture|expectedDir|golden) for .* (?:not found|is empty|is not a directory|is not a file)/.test(message)
  const missingCase = /No cases found matching --case/.test(message)
  if (!missingCanonicalFixtures && !missingCase) return false
  if (!args.case) return true
  return legacyCaseIds.includes(args.case)
}

export async function runEvalOrchestratorCli(argv = process.argv.slice(2), deps = {}) {
  const env = deps.env ?? process.env
  const stdout = deps.stdout ?? process.stdout
  const stderr = deps.stderr ?? process.stderr
  const invocationCwd = deps.invocationCwd ?? process.cwd()
  const loadStateFn = deps.loadStateFn ?? loadOrchestratorState
  const persistStateFn = deps.persistStateFn ?? persistOrchestratorState
  const clearStateFn = deps.clearStateFn ?? clearOrchestratorState
  const loadCaseDefsFn = deps.loadCaseDefsFn ?? loadCaseDefs
  const validateCasePathsFn = deps.validateCasePathsFn ?? validateCasePaths
  const loadLegacyCaseIdsFn = deps.loadLegacyCaseIdsFn ?? loadLegacyCaseIds
  const readConfiguredEvalModelFn = deps.readConfiguredEvalModelFn ?? readConfiguredEvalModel
  const dispatchCasesFn = deps.dispatchCasesFn ?? dispatchCases
  const writeReportFn = deps.writeReportFn ?? writeReport
  const mkdirFn = deps.mkdirFn ?? mkdir
  const runLegacyEvalFn = deps.runLegacyEvalFn ?? runLegacyEval
  const nowFn = deps.nowFn ?? Date.now

  // Hard guard — standalone invocation detection (spec §3.1).
  // Both SPAWN_BRIDGE=orchestrator (Claude Code path) and SUBAGENT_RUNTIME=copilot
  // (Copilot runner path) are valid. Anything else means direct `node` invocation
  // which produces serial execution and must be rejected before any subagent dispatch.
  const spawnBridge = String(env.SPAWN_BRIDGE || '').trim()
  const subagentRuntime = String(env.SUBAGENT_RUNTIME || '').trim()
  if (spawnBridge !== 'orchestrator' && subagentRuntime !== 'copilot') {
    stderr.write(
      'Error: SPAWN_BRIDGE must be "orchestrator" (Claude path) or SUBAGENT_RUNTIME must be "copilot" (Copilot path).\n' +
      'Run via a Claude Code agent (SPAWN_BRIDGE=orchestrator) or via the Copilot runner (SUBAGENT_RUNTIME=copilot).\n' +
      'Direct node invocation produces serial execution and is not supported.\n',
    )
    return 1
  }

  if (usesLegacyOnlyOptions(argv)) {
    stderr.write('[eval] canonical phase-matrix orchestrator does not support this flag set yet; using legacy eval\n')
    return runLegacyEvalFn(argv, { env })
  }

  const args = parseArgs(argv)
  if (args.help) {
    stdout.write(HELP_TEXT)
    return 0
  }

  const resultsRoot = args.out ? resolve(args.out) : DEFAULT_RESULTS_ROOT
  const runsRoot = join(resultsRoot, '_isolated-runs')
  const signature = buildStateSignature({
    caseFilter: args.case ?? null,
    casesPath: args.cases ? resolve(REPO_ROOT, args.cases) : null,
    resultsRoot,
  })
  const statePath = join(resultsRoot, STATE_FILE)
  const existingState = await loadStateFn(statePath, signature)

  const legacyCaseIds = await loadLegacyCaseIdsFn().catch(() => [])
  let caseDefs
  try {
    caseDefs = existingState?.caseDefs ?? await loadCaseDefsFn(args, { invocationCwd })
  } catch (error) {
    if (shouldUseLegacyEvalFallback(args, error, legacyCaseIds)) {
      stderr.write('[eval] canonical phase fixtures unavailable; falling back to legacy eval\n')
      return runLegacyEvalFn(argv, { env, invocationCwd })
    }
    throw error
  }
  if (args.cases && isLegacyCaseSet(caseDefs)) {
    stderr.write('[eval] legacy case file detected; using legacy eval\n')
    return runLegacyEvalFn(argv, { env, invocationCwd })
  }
  try {
    await validateCasePathsFn(caseDefs)
  } catch (error) {
    if (shouldUseLegacyEvalFallback(args, error, legacyCaseIds)) {
      stderr.write('[eval] canonical phase fixtures unavailable; falling back to legacy eval\n')
      return runLegacyEvalFn(argv, { env, invocationCwd })
    }
    throw error
  }

  const runId = existingState?.runId ?? args.runId ?? nowRunId()
  const startedAt = existingState?.startedAt ?? new Date().toISOString()
  const configuredEvalModel = await readConfiguredEvalModelFn()
  const dispatchPlan = buildDispatchPlan(caseDefs, {
    runId,
    resultsRoot,
    runsRoot,
    dispatchTimes: existingState?.dispatchTimes ?? {},
    nowFn,
  })

  if (!existingState) {
    await persistStateFn(statePath, {
      signature,
      runId,
      startedAt,
      dispatchTimes: dispatchPlan.dispatchTimes,
      caseDefs,
    })
  }

  const { outputs, dispatchTimes } = await dispatchCasesFn(caseDefs, {
    runId,
    resultsRoot,
    runsRoot,
    dispatchTimes: dispatchPlan.dispatchTimes,
    onManifest: (manifestPath) => stdout.write(`SPAWN_MANIFEST: ${manifestPath}\n`),
    nowFn,
  })
  const payloads = outputs.map((output, i) => parseCasePayload(output.output, caseDefs[i]?.id))
  const report = buildOrchestratorReport({
    caseDefs,
    payloads,
    startedAt,
    endedAt: new Date().toISOString(),
    runId,
    env,
    configuredEvalModel,
    dispatchTimes,
  })

  if (report.aggregate.dispatch_serial_warning) {
    stderr.write(
      `[eval] WARNING: dispatch spread ${report.aggregate.dispatch_spread_ms}ms exceeded ` +
      `${report.aggregate.parallel_dispatch_threshold_ms}ms\n`,
    )
  }

  const outDir = join(resultsRoot, runId)
  await mkdirFn(outDir, { recursive: true })
  const { jsonPath, mdPath, htmlPath } = await writeReportFn(report, { outDir })
  stdout.write(`eval_report.json: ${jsonPath}\n`)
  stdout.write(`eval_report.md:   ${mdPath}\n`)
  stdout.write(`eval_report.html: ${htmlPath}\n`)
  await clearStateFn(statePath)
  return report.aggregate.unexpected_count > 0 ? 1 : 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runEvalOrchestratorCli().then(
    (code) => process.exit(code),
    (error) => {
      process.stderr.write(`${error.message}\n`)
      process.exit(1)
    },
  )
}
