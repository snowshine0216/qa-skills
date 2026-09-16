import { describe, expect, it } from 'vitest'
import { linkedActionFor } from '../../../../static/investigation/linked-action.mjs'

const freeze = (value) => {
  if (Array.isArray(value)) return Object.freeze(value.map(freeze))
  if (value && typeof value === 'object') {
    return Object.freeze(Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, freeze(child)]),
    ))
  }
  return value
}

const snapshot = (value) => JSON.stringify(value)

function action(overrides = {}) {
  return {
    actionId: 'action-case',
    state: 'proposed',
    version: 'v1',
    approval: null,
    verification: { status: 'unverified' },
    trialStatus: 'backlog',
    effectiveness: { label: 'not-evaluable' },
    links: { caseKeys: ['BCIN-6936'], findingIds: [] },
    ...overrides,
  }
}

describe('linkedActionFor', () => {
  it('linkedActionFor joins by case key or mechanism finding id and reports ambiguity instead of first match', () => {
    const caseMechanisms = freeze([
      { caseKey: 'BCIN-6936', findingId: 'introduction:BCIN-6936' },
      { caseKey: 'BCIN-OTHER', findingId: 'introduction:BCIN-OTHER' },
    ])
    const byCase = freeze(action())
    const byFinding = freeze(action({
      actionId: 'action-finding',
      state: 'approved',
      approval: { digest: 'approval-ref' },
      links: { caseKeys: [], findingIds: ['introduction:BCIN-6936'] },
    }))
    const unrelated = freeze(action({
      actionId: 'action-unrelated',
      links: { caseKeys: ['BCIN-OTHER'], findingIds: [] },
    }))
    const prevention = freeze({ actions: [byCase, byFinding, unrelated] })
    const before = snapshot({ caseMechanisms, prevention })

    expect(linkedActionFor({
      caseKey: 'BCIN-6936',
      caseMechanisms,
      prevention: { actions: [byCase, unrelated] },
    })).toEqual({
      actionId: 'action-case',
      state: 'proposed',
      verificationStatus: 'unverified',
      trialStatus: 'backlog',
      effectiveness: 'not-evaluable',
      proposalVersion: 'v1',
      approvalRef: null,
    })
    expect(linkedActionFor({
      caseKey: 'BCIN-6936',
      caseMechanisms,
      prevention: { actions: [byFinding, unrelated] },
    })).toMatchObject({
      actionId: 'action-finding',
      state: 'approved',
      approvalRef: 'approval-ref',
    })
    expect(linkedActionFor({
      caseKey: 'BCIN-6936',
      caseMechanisms,
      prevention: { actions: [unrelated] },
    })).toBeNull()
    expect(linkedActionFor({
      caseKey: 'BCIN-6936',
      caseMechanisms,
      prevention,
    })).toEqual({
      ambiguous: true,
      actionIds: ['action-case', 'action-finding'],
    })
    expect(snapshot({ caseMechanisms, prevention })).toBe(before)
  })
})
