// CLI orchestration steps for run-eval-orchestrator.mjs (Batch 4 extraction), split out of
// runEvalOrchestratorCli purely to keep that entrypoint function under the line-count limit.
// Both functions are pure composition over already-split policy/execution modules — no new
// behavior, no process.exit.
import { join, resolve } from 'node:path'
import { isLegacyCaseSet, shouldUseLegacyEvalFallback } from './evalCaseLoader.mjs'
import { parseCasePayload, buildOrchestratorReport } from './evalOrchestratorReport.mjs'
import { buildDispatchPlan } from './evalCaseRunnerDispatch.mjs'
import { buildStateSignature } from './evalOrchestratorState.mjs'
import { DEFAULT_RESULTS_ROOT, REPO_ROOT, STATE_FILE, nowRunId } from './evalOrchestratorPaths.mjs'

// Spec §3.1's standalone-invocation guard is RETIRED. It rejected a direct `node`
// invocation because, back when dispatch could fall back to an inline LLM CLI,
// such a run silently executed every case SERIALLY through that fallback. There
// is no fallback any more: a run with nobody to dispatch its manifest emits
// SPAWN_MANIFEST and stops, which announces itself. Guarding on the retired
// selector would have meant keeping the selector alive purely to be checked.

// Resolves the output-root/state-file paths for this invocation and loads any resumable
// state (only adopted if its signature matches this exact case-filter/cases-path/results-root
// combination).
export async function resolveRunState(args, { loadStateFn, loadLegacyCaseIdsFn }) {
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
  return { resultsRoot, runsRoot, signature, statePath, existingState, legacyCaseIds }
}

// Builds the dispatch plan (stamping dispatch times for any new case) and persists fresh
// orchestrator-run state (skipped on resume — existingState is already on disk).
export async function prepareDispatchPlan({ caseDefs, existingState, args, resultsRoot, runsRoot, statePath, signature, nowFn, persistStateFn, readConfiguredEvalModelFn }) {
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

  return { runId, startedAt, configuredEvalModel, dispatchPlan }
}

// Resolves caseDefs for this invocation, falling back to the legacy eval (and returning
// { fallback: <exit code> }) on any of the three legacy-fallback triggers: an unresolvable
// canonical case load, a --cases file that turns out to hold legacy-shaped cases, or a
// canonical fixture/expectedDir/golden path that doesn't exist on disk.
export async function resolveEvalCaseDefs({ existingState, args, invocationCwd, legacyCaseIds, argv, env, stderr, loadCaseDefsFn, validateCasePathsFn, runLegacyEvalFn }) {
  let caseDefs
  try {
    caseDefs = existingState?.caseDefs ?? await loadCaseDefsFn(args, { invocationCwd })
  } catch (error) {
    if (shouldUseLegacyEvalFallback(args, error, legacyCaseIds)) {
      stderr.write('[eval] canonical phase fixtures unavailable; falling back to legacy eval\n')
      return { fallback: await runLegacyEvalFn(argv, { env, invocationCwd }) }
    }
    throw error
  }
  if (args.cases && isLegacyCaseSet(caseDefs)) {
    stderr.write('[eval] legacy case file detected; using legacy eval\n')
    return { fallback: await runLegacyEvalFn(argv, { env, invocationCwd }) }
  }
  try {
    await validateCasePathsFn(caseDefs)
  } catch (error) {
    if (shouldUseLegacyEvalFallback(args, error, legacyCaseIds)) {
      stderr.write('[eval] canonical phase fixtures unavailable; falling back to legacy eval\n')
      return { fallback: await runLegacyEvalFn(argv, { env, invocationCwd }) }
    }
    throw error
  }
  return { caseDefs }
}

// The full post-arg-parsing pipeline: resolve resumable state, resolve caseDefs (or fall back
// to the legacy eval), build the dispatch plan, dispatch + report, then clear state on a clean
// finish. Split out of runEvalOrchestratorCli so that function only has to handle
// dep-resolution, the hard guard, and argument parsing/--help.
export async function runEvalOrchestratorPipeline({ args, argv, env, stdout, stderr, invocationCwd, nowFn, ctx }) {
  const { resultsRoot, runsRoot, signature, statePath, existingState, legacyCaseIds } =
    await resolveRunState(args, { loadStateFn: ctx.loadStateFn, loadLegacyCaseIdsFn: ctx.loadLegacyCaseIdsFn })

  const resolved = await resolveEvalCaseDefs({
    existingState, args, invocationCwd, legacyCaseIds, argv, env, stderr,
    loadCaseDefsFn: ctx.loadCaseDefsFn,
    validateCasePathsFn: ctx.validateCasePathsFn,
    runLegacyEvalFn: ctx.runLegacyEvalFn,
  })
  if ('fallback' in resolved) return resolved.fallback
  const { caseDefs } = resolved

  const { runId, startedAt, configuredEvalModel, dispatchPlan } = await prepareDispatchPlan({
    caseDefs, existingState, args, resultsRoot, runsRoot, statePath, signature, nowFn,
    persistStateFn: ctx.persistStateFn,
    readConfiguredEvalModelFn: ctx.readConfiguredEvalModelFn,
  })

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

// Dispatches the case-runner agents, builds the aggregate report, and writes it to disk —
// the subprocess-execution + report-emission tail of a fresh (non-fallback) invocation.
async function runDispatchAndReport({ caseDefs, runId, resultsRoot, runsRoot, dispatchTimes, startedAt, env, configuredEvalModel, stdout, stderr, dispatchCasesFn, writeReportFn, mkdirFn, nowFn }) {
  const { outputs, dispatchTimes: settledDispatchTimes } = await dispatchCasesFn(caseDefs, {
    runId,
    resultsRoot,
    runsRoot,
    dispatchTimes,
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
    dispatchTimes: settledDispatchTimes,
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
  return report
}
