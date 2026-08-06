import { describe, expect, it } from 'vitest'
import { commitPendingDispatch, reconcilePendingDispatchBudget } from '../lib/dispatchCommit.mjs'

describe('dispatchCommit', () => {
  it('writes task.json before run.json and reconciles budget after a failed run write', async () => {
    const runDir = '/tmp/qpo-run'
    const order = []
    const state = {
      task: { pending_action: null },
      run: { experiment: { subagent_calls_used: 0, subagent_budget: 4 } },
    }
    const writeJson = async (path, value) => {
      order.push(path.endsWith('task.json') ? 'task' : 'run')
      if (path.endsWith('task.json')) state.task = value
      if (path.endsWith('run.json')) throw new Error('simulated run.json failure')
    }

    await expect(commitPendingDispatch({
      runDir,
      run: state.run,
      task: state.task,
      pending: { action: 'analyze' },
      used: 0,
      writeJson,
    })).rejects.toThrow('simulated run.json failure')

    expect(order).toEqual(['task', 'run'])
    expect(state.task.pending_action).toMatchObject({ action: 'analyze', budget_reserved: 1 })
    expect(state.run.experiment.subagent_calls_used).toBe(0)

    const pending = await reconcilePendingDispatchBudget({
      runDir,
      task: state.task,
      run: state.run,
      writeJson: async (path, value) => {
        if (path.endsWith('run.json')) state.run = value
      },
    })

    expect(pending.action).toBe('analyze')
    expect(state.run.experiment.subagent_calls_used).toBe(1)
  })
})
