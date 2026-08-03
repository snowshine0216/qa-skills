import { describe, expect, it } from 'vitest'
import { createQueue, queueItemsForMode, transitionQueue } from '../../lib/confluence-sync/queueState.mjs'

describe('queueState', () => {
  it('sorts frozen items and transitions immutably', () => {
    const queue = createQueue({ runId: 'run-1', items: [{ id: 'p2' }, { id: 'p1' }] })
    const running = transitionQueue(queue, 'p1', 'running')
    const complete = transitionQueue(running, 'p1', 'completed', { attempts: 1 })

    expect(queue.items.map(item => item.id)).toEqual(['p1', 'p2'])
    expect(queue.items[0].status).toBe('pending')
    expect(complete.items[0]).toMatchObject({ status: 'completed', attempts: 1 })
  })

  it('resumes incomplete work and retries only retryable failures', () => {
    const queue = {
      run_id: 'run-1',
      items: [
        { id: 'done', status: 'completed' },
        { id: 'pending', status: 'pending' },
        { id: 'running', status: 'running' },
        { id: 'prepared', status: 'prepared' },
        { id: 'retry', status: 'failed', retryable: true },
        { id: 'terminal', status: 'failed', retryable: false },
      ],
    }

    expect(queueItemsForMode(queue, 'resume').map(item => item.id)).toEqual(['pending', 'running', 'prepared'])
    expect(queueItemsForMode(queue, 'retry-failed').map(item => item.id)).toEqual(['retry'])
  })
})
