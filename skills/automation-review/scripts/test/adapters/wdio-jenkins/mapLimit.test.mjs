import { describe, it, expect } from 'vitest'
import { mapLimit } from '../../../lib/adapters/wdio-jenkins/mapLimit.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

describe('mapLimit', () => {
  it('keeps input order whatever order the calls finish in, with at most `limit` in flight', async () => {
    const state = { inFlight: 0, max: 0 }
    const out = await mapLimit([5, 1, 4, 2, 3, 0], 3, async (n, i) => {
      state.inFlight += 1
      state.max = Math.max(state.max, state.inFlight)
      await sleep(n * 2)
      state.inFlight -= 1
      return `${i}:${n}`
    })
    expect(out).toEqual(['0:5', '1:1', '2:4', '3:2', '4:3', '5:0'])
    expect(state.max).toBe(3)
  })

  it('handles an empty list and rejects when a call rejects', async () => {
    expect(await mapLimit([], 4, async () => 1)).toEqual([])
    await expect(mapLimit([1, 2], 4, async (n) => { if (n === 2) throw new Error('boom'); return n })).rejects.toThrow('boom')
  })
})
