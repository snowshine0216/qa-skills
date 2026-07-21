#!/usr/bin/env node
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeReport } from '../../../lib/eval-harness/reporter.mjs'
import { HELP_TEXT, parseArgs, usesLegacyOnlyOptions } from './lib/eval/evalOrchestratorArgs.mjs'
import {
  loadCaseDefs,
  validateCasePaths,
  loadLegacyCaseIds,
  shouldUseLegacyEvalFallback,
} from './lib/eval/evalCaseLoader.mjs'
import { buildCaseRunnerAgents, buildDispatchPlan, dispatchCases } from './lib/eval/evalCaseRunnerDispatch.mjs'
import { resolveEvalAuthority, readConfiguredEvalModel, buildOrchestratorReport } from './lib/eval/evalOrchestratorReport.mjs'
import { loadOrchestratorState, persistOrchestratorState, clearOrchestratorState } from './lib/eval/evalOrchestratorState.mjs'
import { buildLegacyArgv, runLegacyEval } from './lib/eval/evalLegacyRunner.mjs'
import { isMissingSpawnAuthority, runEvalOrchestratorPipeline } from './lib/eval/evalOrchestratorCliSteps.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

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

  // Hard guard — standalone invocation detection (spec §3.1). Must run before --help.
  if (isMissingSpawnAuthority(env)) {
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

  return runEvalOrchestratorPipeline({ args, argv, env, stdout, stderr, invocationCwd, nowFn, ctx })
}

if (isMainModule(import.meta.url)) {
  runEvalOrchestratorCli().then(
    (code) => process.exit(code),
    (error) => {
      process.stderr.write(`${error.message}\n`)
      process.exit(1)
    },
  )
}
