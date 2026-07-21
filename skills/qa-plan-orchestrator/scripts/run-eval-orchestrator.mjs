#!/usr/bin/env node
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeReport } from '../../../lib/eval-harness/reporter.mjs'
import { DEFAULT_RESULTS_ROOT, REPO_ROOT, STATE_FILE, nowRunId } from './lib/evalOrchestratorPaths.mjs'
import { HELP_TEXT, parseArgs, usesLegacyOnlyOptions } from './lib/evalOrchestratorArgs.mjs'
import {
  loadCaseDefs,
  validateCasePaths,
  loadLegacyCaseIds,
  shouldUseLegacyEvalFallback,
} from './lib/evalCaseLoader.mjs'
import {
  buildCaseRunnerAgents,
  buildDispatchPlan,
  dispatchCases,
} from './lib/evalCaseRunnerDispatch.mjs'
import { resolveEvalAuthority, readConfiguredEvalModel, buildOrchestratorReport } from './lib/evalOrchestratorReport.mjs'
import {
  buildStateSignature,
  loadOrchestratorState,
  persistOrchestratorState,
  clearOrchestratorState,
} from './lib/evalOrchestratorState.mjs'
import { buildLegacyArgv, runLegacyEval } from './lib/evalLegacyRunner.mjs'
import { resolveEvalCaseDefs, runDispatchAndReport } from './lib/evalOrchestratorCliSteps.mjs'

export {
  buildCaseRunnerAgents,
  resolveEvalAuthority,
  buildOrchestratorReport,
  buildDispatchPlan,
  dispatchCases,
  buildLegacyArgv,
  runLegacyEval,
  shouldUseLegacyEvalFallback,
}

const HARD_GUARD_MESSAGE =
  'Error: SPAWN_BRIDGE must be "orchestrator" (Claude path) or SUBAGENT_RUNTIME must be "copilot" (Copilot path).\n' +
  'Run via a Claude Code agent (SPAWN_BRIDGE=orchestrator) or via the Copilot runner (SUBAGENT_RUNTIME=copilot).\n' +
  'Direct node invocation produces serial execution and is not supported.\n'

function resolveCliDeps(deps) {
  return {
    env: deps.env ?? process.env,
    stdout: deps.stdout ?? process.stdout,
    stderr: deps.stderr ?? process.stderr,
    invocationCwd: deps.invocationCwd ?? process.cwd(),
    loadStateFn: deps.loadStateFn ?? loadOrchestratorState,
    persistStateFn: deps.persistStateFn ?? persistOrchestratorState,
    clearStateFn: deps.clearStateFn ?? clearOrchestratorState,
    loadCaseDefsFn: deps.loadCaseDefsFn ?? loadCaseDefs,
    validateCasePathsFn: deps.validateCasePathsFn ?? validateCasePaths,
    loadLegacyCaseIdsFn: deps.loadLegacyCaseIdsFn ?? loadLegacyCaseIds,
    readConfiguredEvalModelFn: deps.readConfiguredEvalModelFn ?? readConfiguredEvalModel,
    dispatchCasesFn: deps.dispatchCasesFn ?? dispatchCases,
    writeReportFn: deps.writeReportFn ?? writeReport,
    mkdirFn: deps.mkdirFn ?? mkdir,
    runLegacyEvalFn: deps.runLegacyEvalFn ?? runLegacyEval,
    nowFn: deps.nowFn ?? Date.now,
  }
}

export async function runEvalOrchestratorCli(argv = process.argv.slice(2), deps = {}) {
  const ctx = resolveCliDeps(deps)
  const { env, stdout, stderr, invocationCwd, nowFn } = ctx

  // Hard guard — standalone invocation detection (spec §3.1).
  // Both SPAWN_BRIDGE=orchestrator (Claude Code path) and SUBAGENT_RUNTIME=copilot
  // (Copilot runner path) are valid. Anything else means direct `node` invocation
  // which produces serial execution and must be rejected before any subagent dispatch.
  const spawnBridge = String(env.SPAWN_BRIDGE || '').trim()
  const subagentRuntime = String(env.SUBAGENT_RUNTIME || '').trim()
  if (spawnBridge !== 'orchestrator' && subagentRuntime !== 'copilot') {
    stderr.write(HARD_GUARD_MESSAGE)
    return 1
  }

  if (usesLegacyOnlyOptions(argv)) {
    stderr.write('[eval] canonical phase-matrix orchestrator does not support this flag set yet; using legacy eval\n')
    return ctx.runLegacyEvalFn(argv, { env })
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
  const existingState = await ctx.loadStateFn(statePath, signature)
  const legacyCaseIds = await ctx.loadLegacyCaseIdsFn().catch(() => [])

  const resolved = await resolveEvalCaseDefs({
    existingState, args, invocationCwd, legacyCaseIds, argv, env, stderr,
    loadCaseDefsFn: ctx.loadCaseDefsFn,
    validateCasePathsFn: ctx.validateCasePathsFn,
    runLegacyEvalFn: ctx.runLegacyEvalFn,
  })
  if ('fallback' in resolved) return resolved.fallback
  const { caseDefs } = resolved

  const runId = existingState?.runId ?? args.runId ?? nowRunId()
  const startedAt = existingState?.startedAt ?? new Date().toISOString()
  const configuredEvalModel = await ctx.readConfiguredEvalModelFn()
  const dispatchPlan = buildDispatchPlan(caseDefs, {
    runId,
    resultsRoot,
    runsRoot,
    dispatchTimes: existingState?.dispatchTimes ?? {},
    nowFn,
  })

  if (!existingState) {
    await ctx.persistStateFn(statePath, {
      signature,
      runId,
      startedAt,
      dispatchTimes: dispatchPlan.dispatchTimes,
      caseDefs,
    })
  }

  const report = await runDispatchAndReport({
    caseDefs, runId, resultsRoot, runsRoot,
    dispatchTimes: dispatchPlan.dispatchTimes,
    startedAt, env, configuredEvalModel, stdout, stderr,
    dispatchCasesFn: ctx.dispatchCasesFn,
    writeReportFn: ctx.writeReportFn,
    mkdirFn: ctx.mkdirFn,
    nowFn,
  })

  await ctx.clearStateFn(statePath)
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
