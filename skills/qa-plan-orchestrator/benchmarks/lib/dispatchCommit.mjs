import { join } from 'node:path'

export const taskPathFor = (runDir) => join(runDir, 'task.json')
export const runPathFor = (runDir) => join(runDir, 'run.json')

export async function commitPendingDispatch({
  runDir,
  run,
  task,
  pending,
  used,
  writeJson,
}) {
  const reserved = used + 1
  const pendingWithBudget = { ...pending, budget_reserved: reserved }
  await writeJson(taskPathFor(runDir), { ...task, pending_action: pendingWithBudget })
  await writeJson(runPathFor(runDir), {
    ...run,
    experiment: { ...run.experiment, subagent_calls_used: reserved },
  })
  return pendingWithBudget
}

export async function reconcilePendingDispatchBudget({
  runDir,
  task,
  run,
  writeJson,
}) {
  const pending = task.pending_action
  const reserved = pending?.budget_reserved
  if (!reserved) return pending
  const used = Number(run.experiment.subagent_calls_used) || 0
  if (used >= reserved) return pending
  await writeJson(runPathFor(runDir), {
    ...run,
    experiment: { ...run.experiment, subagent_calls_used: reserved },
  })
  return pending
}
