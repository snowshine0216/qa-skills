import { attributionView } from '../attribution/view.mjs'
import { readIndexed } from '../ledger/index.mjs'
import { TASK_INDEX } from '../recorder/plan.mjs'
import { repairTasksView, taskView } from '../recorder/tasks.mjs'
import { readTaskEvents } from '../operations/record.mjs'
import { trackAView } from '../metrics/track-a.mjs'
import { aiClosesView } from '../rtt/ai-closes.mjs'
import { aiLabelsView } from '../ai-labels/project.mjs'
import { fixAttemptsView } from '../views/fix-attempts.mjs'
import { reviewQueueView } from '../review/review-card.mjs'
import { prTagsView } from './pull-requests.mjs'
import { AI_LABEL_CONFIRMATION_INDEX } from '../confirm/ai-label.mjs'

export async function recordedTasks(store) {
  let tasks = []
  for (const start of await readIndexed(store, TASK_INDEX)) {
    const events = await readTaskEvents(store, start.snapshot.owner, start.snapshot.taskKey)
    tasks = [...tasks, { task: taskView(events), events: [...events].sort(byTime) }]
  }
  return tasks.sort((left, right) => byTime({ eventTime: left.task.startedAt }, { eventTime: right.task.startedAt }))
}

const byTime = (left, right) => Date.parse(left.eventTime) - Date.parse(right.eventTime)
const isInstant = value => typeof value === 'string' && Number.isFinite(Date.parse(value))

async function trackA(store, input) {
  if (!isInstant(input.cohort?.start) || !isInstant(input.cohort?.end)) throw new Error('INVALID_REQUEST')
  return trackAView(await recordedTasks(store), input.cohort)
}

// T13-03 (amendment R10 Q4): the rtt-eligible source is gone; its modules are deleted in T13-08.
const RTT_REPLACED = 'unavailable (replaced by ai-closes)'

async function aiLabelConfirmations(store) {
  const rows = (await readIndexed(store, AI_LABEL_CONFIRMATION_INDEX))
    .map(({ snapshot: { issueKey, labels, basis, labelWrite, batchId, itemNo, factsDigest } }) =>
      ({ issueKey, labels, basis, labelWrite: labelWrite ? 'pending' : 'none', batchId, itemNo, factsDigest }))
    .sort((left, right) => left.issueKey.localeCompare(right.issueKey, 'en', { numeric: true }))
  return { rows, lines: rows.map(row => `${row.issueKey} · ${row.labels.join(' ') || 'none'} · ${row.basis}` +
    ` · labelWrite: ${row.labelWrite} · ${row.batchId} ${row.itemNo}`) }
}

const VIEWS = {
  'repair-tasks': async store => repairTasksView((await recordedTasks(store)).map(({ task }) => task)),
  'track-a': trackA,
  'fix-attempts': async store => fixAttemptsView(await recordedTasks(store)),
  'review-queue': async store => reviewQueueView(await recordedTasks(store)),
  rtt: async () => RTT_REPLACED,
  'ai-closes': async store => aiClosesView(store),
  'ai-labels': async store => aiLabelsView(store),
  'ai-label-confirmations': aiLabelConfirmations,
  'pr-tags': async (store, input) => prTagsView(store, input.inventories),
  attribution: async store => attributionView((await readIndexed(store, 'findings'))
    .map(record => ({ ...record.snapshot, recordedAt: record.history[0].recordedAt }))),
}

export async function readViews(store, input) {
  const names = input.views ?? []
  if (!Array.isArray(names) || names.some(name => !VIEWS[name])) throw new Error('INVALID_REQUEST')
  let views = {}
  for (const name of names) views = { ...views, [name]: await VIEWS[name](store, input) }
  return views
}
