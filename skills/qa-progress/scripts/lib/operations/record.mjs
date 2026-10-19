import { HUMAN_REVIEW, assertRecorderEvent } from '../recorder/contract.mjs'
import { TASK_INDEX, planRecorderEvent, recorderSourceKey, taskIndexName } from '../recorder/plan.mjs'
import { taskView } from '../recorder/tasks.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex, readIndex, readIndexed } from '../ledger/index.mjs'

export async function readTaskEvents(store, owner, taskKey) {
  return (await readIndexed(store, taskIndexName(owner, taskKey))).map(record => record.snapshot)
}

export async function assertStarted(store, event) {
  if (event.kind === 'task-start') return
  if ((await readIndex(store, taskIndexName(event.owner, event.taskKey))).length === 0) throw new Error('TASK_NOT_STARTED')
}

export async function saveRecorderEvent(store, event) {
  const plan = planRecorderEvent(event)
  const envelope = { actor: event.actor, recordedAt: event.now }
  const receipt = await appendAccepted(store, plan, envelope)
  const readback = await verifiedReadback(store, receipt)
  await addToIndex(store, taskIndexName(event.owner, event.taskKey), [plan.id], envelope)
  if (event.kind === 'task-start') await addToIndex(store, TASK_INDEX, [plan.id], envelope)
  return { status: 'saved', verified: true, replay: receipt.replay, ...readback }
}

// A failed save never claims coverage: the owner keeps an exportable event and retry key.
export const pendingImport = (event, error, operation = 'record') => ({ apiVersion: 'qa-progress/v1', operation, exitCode: 3,
  error: ['STORE_BUSY', 'SOURCE_CONFLICT', 'READBACK_FAILURE'].includes(error.message) ? error.message : 'EXECUTION_OR_STORE_FAILURE',
  save: { status: 'not-saved' }, pendingImport: { retryKey: recorderSourceKey(event), event } })

// A verdict is the owner's answer, so only review-fix writes it (G1).
export async function record(input, { store }) {
  const event = assertRecorderEvent(input)
  if (event.kind === HUMAN_REVIEW) throw new Error('INVALID_REQUEST')
  await assertStarted(store, event)
  try {
    const saved = await saveRecorderEvent(store, event)
    return { apiVersion: 'qa-progress/v1', operation: 'record', exitCode: 0, owner: event.owner, save: saved,
      task: taskView(await readTaskEvents(store, event.owner, event.taskKey)) }
  } catch (error) { return pendingImport(event, error) }
}
