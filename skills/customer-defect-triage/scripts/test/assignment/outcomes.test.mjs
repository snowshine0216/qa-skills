import { describe, expect, it } from 'vitest'
import { appendOutcome } from '../../lib/assignment/outcomes.mjs'

export const outcomeEntry = (overrides = {}) => ({
  at: '2026-08-16T12:00:00.000Z',
  issueKey: 'BCFR-5960',
  actorAccountId: 'op-1',
  selectedAccountId: 'qe-a',
  assignmentReason: 'capacity',
  assignmentNote: null,
  proposal: null,
  commandId: 'cmd-1',
  ...overrides,
})

describe('assignment outcomes journal', () => {
  it('appends a frozen entry and leaves the previous journal untouched', () => {
    const first = appendOutcome([], outcomeEntry())
    const second = appendOutcome(first, outcomeEntry({
      commandId: 'cmd-2', assignmentReason: 'availability', assignmentNote: 'handoff',
    }))
    expect(second).not.toBe(first)
    expect(first).toHaveLength(1)
    expect(second).toHaveLength(2)
    expect(second[0]).toBe(first[0])
    expect(second[1]).toMatchObject({
      commandId: 'cmd-2',
      assignmentReason: 'availability',
      assignmentNote: 'handoff',
    })
    expect(Object.isFrozen(first)).toBe(true)
    expect(Object.isFrozen(second)).toBe(true)
    expect(Object.isFrozen(first[0])).toBe(true)
    expect(() => { first.push(outcomeEntry({ commandId: 'cmd-x' })) }).toThrow()
    expect(() => { first[0].assignmentReason = 'other' }).toThrow()
    expect(() => { second[0].selectedAccountId = 'qe-b' }).toThrow()
  })

  it('requires the outcome identity fields', () => {
    for (const key of ['at', 'issueKey', 'actorAccountId', 'selectedAccountId', 'assignmentReason', 'commandId']) {
      expect(() => appendOutcome([], outcomeEntry({ [key]: null }))).toThrow(new RegExp(key, 'i'))
    }
    expect(appendOutcome([], outcomeEntry({ assignmentNote: null, proposal: null })).at(-1))
      .toMatchObject({ assignmentNote: null, proposal: null })
  })
})
