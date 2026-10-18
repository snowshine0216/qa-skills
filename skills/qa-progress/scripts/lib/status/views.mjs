import { attributionView } from '../attribution/view.mjs'
import { readIndexed } from '../ledger/index.mjs'
import { TASK_INDEX } from '../recorder/plan.mjs'
import { repairTasksView, taskView } from '../recorder/tasks.mjs'
import { readTaskEvents } from '../operations/record.mjs'

async function repairTasks(store) {
  let tasks = []
  for (const start of await readIndexed(store, TASK_INDEX)) {
    tasks = [...tasks, taskView(await readTaskEvents(store, start.snapshot.owner, start.snapshot.taskKey))]
  }
  return repairTasksView(tasks.sort((left, right) => left.startedAt.localeCompare(right.startedAt)))
}

const VIEWS = {
  'repair-tasks': repairTasks,
  attribution: async store => attributionView((await readIndexed(store, 'findings'))
    .map(record => ({ ...record.snapshot, recordedAt: record.history[0].recordedAt }))),
}

export async function readViews(store, names = []) {
  if (!Array.isArray(names) || names.some(name => !VIEWS[name])) throw new Error('INVALID_REQUEST')
  let views = {}
  for (const name of names) views = { ...views, [name]: await VIEWS[name](store) }
  return views
}
