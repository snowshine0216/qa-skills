import { runFixConfirmation } from '../confirmation/workflow.mjs'
import { validateInput } from '../confirmation/contract.mjs'
import { failedResponse } from '../confirmation/failure.mjs'
import { readinessGap, bindProgram } from './binding.mjs'
import { createControlledExecutor } from './driver.mjs'
import { captureRoot, createCaptureReader } from './captures.mjs'

async function effectiveInput(input, library, store) {
  if (!input.resume) {
    const bound = bindProgram(input, library)
    return { input: bound, snapshot: bound }
  }
  const saved = await store.read(input.resume.workId)
  if (!saved) return { input, snapshot: null }
  const previous = saved.snapshot, supplied = { ...previous, ...(input.changes ?? {}) }
  const bound = bindProgram(supplied, library)
  const changes = { ...(input.changes ?? {}), checks: bound.checks,
    executionFingerprint: bound.executionFingerprint, evidenceFingerprint: bound.evidenceFingerprint }
  return { input: { ...input, changes }, snapshot: { ...previous, ...changes } }
}

const blockedScope = async (_check, context) => ({ status: 'blocked', target: context.target, observed: 'Browser actions not executed',
  blocker: { known: true, reason: 'Saved Library scope unavailable', source: 'Saved-work read prerequisite' },
  limitations: ['Cannot bind authorized browser actions to saved work'] })

export async function runLibraryConfirmation(bundle, { store, clock, root, openBrowser } = {}) {
  let input, executor
  try {
    const supplied = structuredClone(bundle)
    validateInput(supplied.input)
    let prepared
    try { prepared = await effectiveInput(supplied.input, supplied.library, store) }
    catch { return runFixConfirmation(supplied.input, { store, clock, evidenceReader: async () => null, executor: blockedScope }) }
    input = prepared.input
    const snapshot = prepared.snapshot
    if (!snapshot) return runFixConfirmation(input, { store, clock, evidenceReader: async () => null, executor: blockedScope })
    const gap = readinessGap(snapshot, supplied.library)
    if (gap) return runFixConfirmation(input, { store, clock, evidenceReader: async () => null, executor: async () => ({ status: 'blocked', target: snapshot.target ?? null,
      observed: 'Browser actions not executed', blocker: { known: true, reason: gap, source: 'Library pre-action contract validation' },
      limitations: [gap, 'No live/customer execution authorized'] }) })
    executor = createControlledExecutor(supplied.library, { root: captureRoot(root), ...(openBrowser ? { openBrowser } : {}) })
    const result = await runFixConfirmation(input, { store, clock, executor: executor.execute, evidenceReader: createCaptureReader(root) })
    return executor.dependencyMissing() && result.exitCode === 0 ? { ...result, exitCode: 2 } : result
  } catch (error) { return failedResponse(error, { exitCode: 1 }) }
  finally { if (executor) await executor.close() }
}
