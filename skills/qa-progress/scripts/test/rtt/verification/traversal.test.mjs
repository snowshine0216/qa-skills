import { it, expect } from 'vitest'
import { readOffsetEvidence } from '../../../lib/rtt/verification/traversal.mjs'

it.each(['comments', 'history'])('C04 %s refuses missing/changing bounds, repeated offsets and malformed arrays', async kind => {
  const field = kind === 'comments' ? 'comments' : 'values'
  for (const broken of [
    { startAt: 1, [field]: [{ id: '2' }] },
    { startAt: 1, total: 3, [field]: [{ id: '2' }] },
    { startAt: 0, total: 2, [field]: [{ id: '2' }] },
    { startAt: 1, total: 2, [field]: {} },
    { startAt: 1, total: 2, [field]: [] },
    { startAt: 1, total: 2, [field]: [{ id: '1' }] },
  ]) {
    let calls = 0
    const result = await readOffsetEvidence('OLD-1', kind, async () => ++calls === 1
      ? { startAt: 0, total: 2, [field]: [{ id: '1' }] } : broken)
    expect(result.status).toBe('partial')
    expect(result.terminalReached).toBe(false)
    expect(result.entries[0]).toEqual({ id: '1' })
    expect(calls).toBe(2)
    expect(result.pages).toHaveLength(2)
  }
})

it.each(['comments', 'history'])('C04 %s preserves prefix and separate terminal error on later failure', async kind => {
  const field = kind === 'comments' ? 'comments' : 'values'
  let calls = 0
  const result = await readOffsetEvidence('OLD-1', kind, async () => {
    if (++calls === 2) throw Object.assign(new Error('private server error'), { status: 503 })
    return { startAt: 0, total: 2, [field]: [{ id: '1' }] }
  })
  expect(result).toMatchObject({ status: 'partial', terminalReached: false, entries: [{ id: '1' }], error: { status: 503 } })
  expect(JSON.stringify(result)).not.toContain('private server error')
})
