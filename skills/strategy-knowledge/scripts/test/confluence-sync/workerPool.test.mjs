import { describe, expect, it } from 'vitest'
import { runWorkerPool } from '../../lib/confluence-sync/workerPool.mjs'

describe('runWorkerPool', () => {
  it('bounds concurrency and returns results in stable identity order', async () => {
    let active = 0
    let observedMax = 0
    const worker = async item => {
      active += 1
      observedMax = Math.max(observedMax, active)
      await new Promise(resolve => setTimeout(resolve, item.delay))
      active -= 1
      return { id: item.id, value: item.id }
    }
    const result = await runWorkerPool([
      { id: '3', delay: 1 },
      { id: '1', delay: 8 },
      { id: '2', delay: 3 },
    ], { limit: 2, worker, keyOf: item => item.id })

    expect(observedMax).toBe(2)
    expect(result.max_concurrency).toBe(2)
    expect(result.results.map(row => row.id)).toEqual(['1', '2', '3'])
  })

  it('never reorders the steps inside one page worker', async () => {
    const events = []
    await runWorkerPool([{ id: 'p1' }], {
      limit: 4,
      keyOf: item => item.id,
      worker: async item => {
        events.push(`${item.id}:body`)
        await Promise.resolve()
        events.push(`${item.id}:attachments`)
        return item
      },
    })

    expect(events).toEqual(['p1:body', 'p1:attachments'])
  })
})
