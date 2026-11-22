// The stage stamp wrappers (runstate/stamps.mjs): a start and an end stamp around a piece of work, or an end
// stamp after it; the end stamp also follows a failure; a stamp failure is a warning, never a throw.
import { describe, expect, it } from 'vitest'
import { stampAround, stampEndAfter, stampStartIfNewSession } from '../../lib/runstate/stamps.mjs'

const recording = (result = { ok: true }) => {
  const calls = []
  const stamp = async (a) => {
    calls.push(a)
    if (result instanceof Error) throw result
    return result
  }
  return { calls, stampIo: { stamp, hasSessionStamp: () => false } }
}

describe('stampAround', () => {
  it('stamps start, runs the work, stamps end; returns the work value and no warnings', async () => {
    const { calls, stampIo } = recording()
    const order = []
    const out = await stampAround(stampIo, '/r', 'automation-review-file', async () => {
      order.push(calls.length)
      return { exitCode: 0 }
    })
    expect(out).toEqual({ value: { exitCode: 0 }, warnings: [] })
    expect(order).toEqual([1])
    expect(calls).toEqual([
      { skill: 'automation-review-file', runDir: '/r', phase: 'start' },
      { skill: 'automation-review-file', runDir: '/r', phase: 'end' },
    ])
  })

  it('a failed stamp is a warning; the work still runs', async () => {
    const { stampIo } = recording({ ok: false, warning: 'stamp x: timed out after 10000 ms' })
    const out = await stampAround(stampIo, '/r', 'automation-review-file', async () => 7)
    expect(out).toEqual({ value: 7, warnings: ['stamp x: timed out after 10000 ms', 'stamp x: timed out after 10000 ms'] })
  })

  it('a throwing stamp is a warning too', async () => {
    const { stampIo } = recording(new Error('boom'))
    expect(await stampAround(stampIo, '/r', 'automation-review-file', async () => 1)).toEqual({ value: 1, warnings: ['stamp start: boom', 'stamp end: boom'] })
  })

  it('work that throws still gets its end stamp, and the error is rethrown', async () => {
    const { calls, stampIo } = recording()
    await expect(stampAround(stampIo, '/r', 'automation-review-file', async () => { throw new Error('jira down') })).rejects.toThrow('jira down')
    expect(calls.map((c) => c.phase)).toEqual(['start', 'end'])
  })
})

describe('stampEndAfter', () => {
  it('runs the work, then stamps end only', async () => {
    const { calls, stampIo } = recording()
    expect(await stampEndAfter(stampIo, '/f', 'automation-review-fix', async () => 'done')).toEqual({ value: 'done', warnings: [] })
    expect(calls).toEqual([{ skill: 'automation-review-fix', runDir: '/f', phase: 'end' }])
  })

  it('work that throws still gets its end stamp, and the error is rethrown', async () => {
    const { calls, stampIo } = recording()
    await expect(stampEndAfter(stampIo, '/f', 'automation-review-fix', async () => { throw new Error('x') })).rejects.toThrow('x')
    expect(calls.map((c) => c.phase)).toEqual(['end'])
  })
})

describe('stampStartIfNewSession', () => {
  it('asks whether this session already stamped the given skill; starts it when not', async () => {
    const asked = []
    const calls = []
    const stampIo = { stamp: async (a) => { calls.push(a); return { ok: true } }, hasSessionStamp: (dir, skill) => { asked.push([dir, skill]); return skill === 'automation-review' } }
    expect(await stampStartIfNewSession(stampIo, '/r', 'automation-review-hand')).toEqual([])
    expect(await stampStartIfNewSession(stampIo, '/r')).toEqual([])
    expect(asked).toEqual([['/r', 'automation-review-hand'], ['/r', 'automation-review']])
    expect(calls).toEqual([{ skill: 'automation-review-hand', runDir: '/r', phase: 'start' }])
  })
})
