import { optionValue } from '../cli-options.mjs'
import { bindCompletenessRuntime, runVerifyCompletenessOrder } from '../completeness/index.mjs'
import { createDefaultIngest } from '../operations/ingest.mjs'
import { hourlyRunId } from '../operations/schedule.mjs'
import { runOnce } from '../operations/run-once.mjs'
import { resumeRun } from '../operations/run-resume.mjs'
import { runVerifyOperations } from '../operations/verify-operations.mjs'
import { runVerifyProductionDelivery } from '../operations/verify-delivery.mjs'
import { EXACT_SOURCE_PROJECTS } from '../source-scope.mjs'
import { csv, failure, required } from '../stage4/options.mjs'
import { createVersionBundle } from '../version-bundle.mjs'

const wrap = (fn) => (runtime) => async (args) => {
  try {
    const result = await fn(args, runtime)
    return { exitCode: 0, stdout: result?.path ? `${result.path}\n` : '', stderr: '' }
  } catch (error) {
    return failure(error)
  }
}

const defaultBundle = (runtime) => createVersionBundle({
  codeRevision: runtime.currentCommit(),
  reducerVersion: 'proposal-reducer-v1',
  contractVersion: 'proposal-contract-v1',
  requestedProvider: 'codex',
  requestedModel: 'gpt-5.6-terra',
  requestedReasoning: 'medium',
})

const runInput = (args, runtime) => {
  const options = required(args, ['--output-dir'], 'run-once requires --output-dir <dir>')
  const now = runtime.now?.() ?? new Date().toISOString()
  const runId = optionValue(args, '--run-id') ?? hourlyRunId(now)
  const fingerprints = csv(optionValue(args, '--fingerprints') ?? '')
  return {
    outputDir: options['--output-dir'],
    runId,
    ownerId: 'run-once',
    pid: process.pid,
    now,
    versionBundle: defaultBundle(runtime),
    projects: [...EXACT_SOURCE_PROJECTS],
    ...(fingerprints.length > 0 ? { fingerprints } : {}),
    proposalNeeded: args.includes('--proposal-needed'),
    resultPath: optionValue(args, '--result'),
  }
}

const handleRunOnce = (runtime) => async (args) => {
  try {
    const bound = bindCompletenessRuntime({
      ...runtime,
      ingestJira: runtime.ingestJira ?? createDefaultIngest(runtime),
    })
    const input = runInput(args, bound)
    const result = args.includes('--resume')
      ? await resumeRun(input, bound)
      : await runOnce(input, bound)
    const path = result.manifestPath ?? result.runReportPath
    return { exitCode: 0, stdout: `${result.status}\n${path}\n`, stderr: '' }
  } catch (error) {
    return failure(error)
  }
}

export const stage7OperationsHandlers = (runtime) => ({
  'run-once': handleRunOnce(runtime),
  'verify-operations': wrap(runVerifyOperations)(runtime),
  'verify-production-delivery': wrap(runVerifyProductionDelivery)(runtime),
  'verify-completeness-order': wrap(runVerifyCompletenessOrder)(runtime),
})
