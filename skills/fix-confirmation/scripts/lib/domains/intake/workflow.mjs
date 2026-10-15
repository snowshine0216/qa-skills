import { failedResponse } from '../confirmation/failure.mjs'
import { validateRequest } from './contract.mjs'
import { prefill } from './prefill.mjs'
import { materialQuestions } from './gate.mjs'
import { retainIntake } from './retention.mjs'
import { retainedReceipt } from './receipts.mjs'
import { validateInput } from '../confirmation/contract.mjs'
import { runFixConfirmation } from '../confirmation/workflow.mjs'

export async function runJiraFixConfirmation(request, { store, executor, jiraReadAdapter, clock = () => new Date().toISOString() } = {}) {
  try { request = validateRequest(request) } catch (error) { return failedResponse(error, { exitCode: 1 }) }
  let snapshots = structuredClone(request.snapshots ?? [])
  if (request.jira) {
    if (!jiraReadAdapter?.read) return failedResponse(new Error('Missing adapter'), { exitCode: 2 })
    try {
      snapshots = [...snapshots, ...await jiraReadAdapter.read(request.jira)]
      validateRequest({ ...request, snapshots })
    } catch (error) { return failedResponse(error, { exitCode: 1 }) }
  }
  const facts = prefill(request.input, snapshots)
  try { validateInput(facts.input) } catch (error) { return failedResponse(error, { exitCode: 1 }) }
  const questions = [...materialQuestions(facts.input, request.safety),
    ...(facts.materialConflicts.length ? ['Resolve material source conflicts'] : [])]
  const intake = { ...facts, questions, sources: snapshots.map(retainedReceipt), safety: request.safety ?? {},
    snapshots, lifecycle: questions.length ? 'paused' : 'ready', verdict: null }
  let retained
  try { retained = await retainIntake(request, intake, { store, clock }) }
  catch (error) { return failedResponse(error) }
  if (retained.exitCode !== 0) return retained
  if (questions.length) return retained
  const source = { read: async () => ({ receipt: { sourceId: request.input.sourceKey,
    status: 'partial', coverage: 'Retained source resources and contained facts only',
    omissions: ['No actual historical/customer/access readiness established'], resources: intake.sources } }) }
  const result = await runFixConfirmation({ ...facts.input, materialConflicts: facts.materialConflicts,
    jiraIntake: intake, intakeReference: { id: retained.intakeId, revisionId: retained.revisionId, digest: retained.snapshotDigest } },
  { store, executor, clock, source })
  return { ...result, intakeId: retained.intakeId, sourceReceipts: intake.sources, questions }
}
