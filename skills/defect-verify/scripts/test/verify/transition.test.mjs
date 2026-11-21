import { describe, it, expect } from 'vitest'
import { pickCloseTransition, describeTransitions } from '../../lib/verify/transition.mjs'

// The BCVE workflow from Ready For Validation, as GET /rest/api/3/issue/<KEY>/transitions returns it (trimmed).
const BCVE = Object.freeze([
  { id: '31', name: 'Resolve', to: { name: 'Done', id: '10001' } },
  { id: '41', name: 'Validation In Progress', to: { name: 'Validation In Progress', id: '10200' } },
  { id: '11', name: 'To Do', to: { name: 'To Do', id: '10000' } },
  { id: '21', name: 'In Progress', to: { name: 'In Progress', id: '3' } },
])

describe('pickCloseTransition', () => {
  it('picks the one transition whose target status is Done', () => {
    expect(pickCloseTransition(BCVE)).toEqual({ id: '31', name: 'Resolve', to: 'Done' })
  })
  it('matches the target status case-insensitively', () => {
    const lower = [{ id: '7', name: 'Finish', to: { name: 'done' } }]
    expect(pickCloseTransition(lower)).toEqual({ id: '7', name: 'Finish', to: 'done' })
  })
  it('an override picks the transition with that name, case-insensitively', () => {
    expect(pickCloseTransition(BCVE, 'to do')).toEqual({ id: '11', name: 'To Do', to: 'To Do' })
  })
  it('an override that matches nothing is an error listing every transition', () => {
    expect(() => pickCloseTransition(BCVE, 'Done')).toThrow(/no transition named "Done"[\s\S]*Resolve -> Done \(31\)[\s\S]*In Progress -> In Progress \(21\)/)
  })
  it('no transition to Done is an error listing every transition', () => {
    const noDone = BCVE.slice(1)
    expect(() => pickCloseTransition(noDone)).toThrow(/no transition leads to Done[\s\S]*To Do -> To Do \(11\)/)
  })
  it('two transitions to Done is an error listing both', () => {
    const two = [...BCVE, { id: '51', name: 'Close', to: { name: 'Done' } }]
    expect(() => pickCloseTransition(two)).toThrow(/2 transitions lead to Done[\s\S]*Resolve -> Done \(31\)[\s\S]*Close -> Done \(51\)/)
  })
  it('an empty or missing list is an error', () => {
    expect(() => pickCloseTransition([])).toThrow(/no transition leads to Done[\s\S]*\(none\)/)
    expect(() => pickCloseTransition(undefined)).toThrow(/no transition leads to Done/)
  })
  it('does not mutate its input', () => {
    const copy = JSON.parse(JSON.stringify(BCVE))
    pickCloseTransition(copy, 'Resolve')
    expect(copy).toEqual(BCVE)
  })
})

describe('describeTransitions', () => {
  it('renders each transition as "name -> target (id)"', () => {
    expect(describeTransitions(BCVE.slice(0, 2))).toBe('  Resolve -> Done (31)\n  Validation In Progress -> Validation In Progress (41)')
  })
  it('tolerates a transition without a target', () => {
    expect(describeTransitions([{ id: '9', name: 'Odd' }])).toBe('  Odd -> ? (9)')
  })
})
