import { endStageTrace, openStageTrace } from '../trace/stageTrace.mjs'
import { invalidatedRunMessage } from '../run-context/runInvalidation.mjs'
import { readRunInvalidation } from '../run-context/runInvalidationIo.mjs'
import { isInvalidatedRun } from './stageResumeGuards.mjs'

export async function refuseIfInvalidated(opts) {
  const { classification } = await readRunInvalidation(opts.runDir)
  // Read failures never refuse here: a corrupt task.json stays on the traced
  // loadTracedStageState path (stageDispatchEarlyTrace.test.mjs).
  if (!isInvalidatedRun(classification)) return
  const traceContext = await openStageTrace(opts.runDir, opts.stage)
  const message = invalidatedRunMessage({ runDir: opts.runDir, classification })
  await endStageTrace(traceContext, { error: new Error(message) })
  console.error(message)
  process.exit(3)
}
