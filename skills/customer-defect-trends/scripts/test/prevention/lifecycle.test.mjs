import { describe, expect, it } from 'vitest'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { assemblePrevention } from '../../lib/prevention/assemble.mjs'
import { recordImplementation } from '../../lib/prevention/lifecycle.mjs'
import { approvalInput, freeze, trendsProposal } from './fixtures/proposal.mjs'

const snapshot = (value) => JSON.stringify(value)

function approvedAction(overrides = {}) {
  const proposal = trendsProposal(overrides)
  return freeze(approveAction({ proposal, approval: approvalInput(proposal) }).action)
}

const IMPLEMENTATION = freeze({
  locator: 'skills/customer-defect-trends/scripts/lib/prevention/lifecycle.mjs',
  revision: 'a'.repeat(40),
  appliedAt: '2026-09-16T00:00:00.000Z',
  evidenceDigest: 'implementation-evidence-digest',
})

describe('recordImplementation', () => {
  it('recordImplementation requires an approved digest-bound action and an implementation locator revision and leaves verification unverified', () => {
    const action = approvedAction()
    const before = snapshot(action)
    const result = recordImplementation({ action, implementation: IMPLEMENTATION })

    expect(result.recorded).toBe(true)
    expect(result.action).toMatchObject({
      state: 'implemented',
      verification: { status: 'unverified' },
      implementation: {
        ...IMPLEMENTATION,
        recordedBy: 'pilot-owner',
      },
    })
    expect(result.action.history).toHaveLength(action.history.length + 1)
    expect(result.action.history.at(-1)).toMatchObject({
      type: 'implementation',
      locator: IMPLEMENTATION.locator,
      revision: IMPLEMENTATION.revision,
    })
    expect(recordImplementation({
      action,
      implementation: { ...IMPLEMENTATION, locator: undefined },
    })).toEqual({ recorded: false, reason: 'implementation-locator-required' })
    expect(recordImplementation({
      action,
      implementation: { ...IMPLEMENTATION, revision: undefined },
    })).toEqual({ recorded: false, reason: 'implementation-locator-required' })
    expect(recordImplementation({
      action: freeze({ ...action, state: 'proposed', approval: undefined }),
      implementation: IMPLEMENTATION,
    })).toEqual({ recorded: false, reason: 'approval-required' })
    expect(recordImplementation({
      action: freeze({ ...action, digest: 'drifted-proposal-digest' }),
      implementation: IMPLEMENTATION,
    })).toEqual({ recorded: false, reason: 'proposal-binding-mismatch' })
    expect(snapshot(action)).toBe(before)
    expect(result.action.state).not.toBe('proven')
  })

  it('assemblePrevention adds immutable case and finding links from proposal records', () => {
    const action = approvedAction({
      supportedGap: { id: 'gap-1', kind: 'detection', caseKeys: ['CASE-1'] },
      hypothesis: { explicit: true, findingIds: ['introduction:CASE-1'] },
    })
    const before = snapshot(action)
    const assembled = assemblePrevention({ prevention: { actions: [action] } })

    expect(assembled.actions[0].links).toEqual({
      caseKeys: ['CASE-1'],
      findingIds: ['introduction:CASE-1'],
    })
    expect(assembled.dossiers[0].links).toEqual(assembled.actions[0].links)
    expect(snapshot(action)).toBe(before)
  })
})
