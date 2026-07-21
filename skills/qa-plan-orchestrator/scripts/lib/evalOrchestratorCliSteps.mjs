// CLI orchestration steps for run-eval-orchestrator.mjs (Batch 4 extraction), split out of
// runEvalOrchestratorCli purely to keep that entrypoint function under the line-count limit.
// Both functions are pure composition over already-split policy/execution modules — no new
// behavior, no process.exit.
import { join } from 'node:path'
import { isLegacyCaseSet, shouldUseLegacyEvalFallback } from './evalCaseLoader.mjs'
import { parseCasePayload, buildOrchestratorReport } from './evalOrchestratorReport.mjs'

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

// Dispatches the case-runner agents, builds the aggregate report, and writes it to disk —
// the subprocess-execution + report-emission tail of a fresh (non-fallback) invocation.
export async function runDispatchAndReport({ caseDefs, runId, resultsRoot, runsRoot, dispatchTimes, startedAt, env, configuredEvalModel, stdout, stderr, dispatchCasesFn, writeReportFn, mkdirFn, nowFn }) {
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
