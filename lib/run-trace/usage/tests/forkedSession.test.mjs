import { describe, it, expect } from 'vitest'
import { forkSourcesOf, withoutForkedPrefix } from '../forkedSession.mjs'

// A Claude Code session forked from another (resume into a new id) starts with a copy of the source
// history; each copied assistant line carries requestSessionId = the source session.
const line = (o) => JSON.stringify(o)
const meta = line({ type: 'custom-title', sessionId: 'B' })
const copiedUser = line({ type: 'user', sessionId: 'B', timestamp: '2026-11-28T03:00:00Z' })
const copied = (n) => line({ type: 'assistant', sessionId: 'B', requestSessionId: 'A', timestamp: `2026-11-28T03:0${n}:00Z`, message: { id: `m${n}` } })
const own = (n) => line({ type: 'assistant', sessionId: 'B', timestamp: `2026-11-28T06:1${n}:00Z`, message: { id: `o${n}` } })
const ownUser = line({ type: 'user', sessionId: 'B', timestamp: '2026-11-28T06:14:25Z' })

describe('forkSourcesOf', () => {
  it('names the other sessions the copied lines came from, once each', () => {
    expect(forkSourcesOf([meta, copiedUser, copied(1), copied(2), ownUser, own(1)], 'B')).toEqual(['A'])
  })

  it('is empty for a session with no copied lines, or lines that name the session itself', () => {
    expect(forkSourcesOf([ownUser, own(1), line({ type: 'assistant', requestSessionId: 'B' }), '{bad'], 'B')).toEqual([])
  })
})

describe('withoutForkedPrefix', () => {
  it('drops every line up to the last copied one, so only the fork\'s own history is left', () => {
    expect(withoutForkedPrefix([meta, copiedUser, copied(1), copied(2), ownUser, own(1)], 'B')).toEqual([ownUser, own(1)])
  })

  it('keeps every line of a session that was not forked', () => {
    const lines = [meta, ownUser, own(1), own(2)]
    expect(withoutForkedPrefix(lines, 'B')).toEqual(lines)
  })

  it('never drops an own assistant line, even one before a copied line', () => {
    const lines = [ownUser, own(1), copied(3), own(2)]
    expect(withoutForkedPrefix(lines, 'B')).toEqual([own(1), own(2)])
  })
})
