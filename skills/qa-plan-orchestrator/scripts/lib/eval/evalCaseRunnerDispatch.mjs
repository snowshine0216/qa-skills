// Case-runner subprocess/agent dispatch (Batch 4 extraction from run-eval-orchestrator.mjs).
//
// Builds the per-case agent prompt + dispatch plan, then fans cases out via
// runSourceFamilyAgents. On an OrchestratorSpawnSignal (the spawn-manifest retry path) it waits
// for each agent's output file to appear, writing a timeout payload for any that never show up,
// before re-invoking the runner to collect the settled outputs.
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { runSourceFamilyAgents, OrchestratorSpawnSignal } from '../spawnAgents.mjs'
import {
  CASE_RUNNER_AGENT_NAME,
  DEFAULT_RESULTS_ROOT,
  DEFAULT_RUNS_ROOT,
  DEFAULT_AGENT_WAIT_TIMEOUT_MS,
  REPO_ROOT,
} from './evalOrchestratorPaths.mjs'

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
import { runEvalPhaseCase } from './skills/qa-plan-orchestrator/scripts/lib/eval/evalPhaseRunner.mjs'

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
