import { describe, expect, it } from 'vitest'
import { overlayAcceptedApplicability } from '../../lib/clarification/overlay.mjs'
import { COMPOSE, CONSUME, overlaySpine } from './fixtures.mjs'

function acceptedApplicability({ coord, decision }) {
  return {
    question_id: `clq_${decision}_${coord.mode}`,
    implicated_property: 'applicability',
    status: 'accepted',
    selected_choice_id: `ch_${decision}`,
    coverage_coordinates: [{ ...coord }],
    closing_value: { decision },
    choices: [{
      choice_id: `ch_${decision}`,
      closing_value: { decision },
      impact: decision === 'not_applicable' ? 'not_applicable' : 'executable',
    }],
  }
}

describe('overlayAcceptedApplicability', () => {
  it('returns a new identity copy when decisions are missing or empty', () => {
    const spine = overlaySpine(['compose', 'consume'])
    const missing = overlayAcceptedApplicability(spine, null)
    const empty = overlayAcceptedApplicability(spine, {})
    expect(missing).not.toBe(spine)
    expect(empty).not.toBe(spine)
    expect(missing).toEqual(spine)
    expect(empty).toEqual(spine)
    expect(missing).not.toHaveProperty('operator_overrides')
  })

  it('does not mutate the input spine or decisions', () => {
    const spine = overlaySpine(['compose', 'consume'])
    const decisions = {
      q1: acceptedApplicability({ coord: CONSUME, decision: 'not_applicable' }),
    }
    const beforeSpine = JSON.stringify(spine)
    const beforeDecisions = JSON.stringify(decisions)
    overlayAcceptedApplicability(spine, decisions)
    expect(JSON.stringify(spine)).toBe(beforeSpine)
    expect(JSON.stringify(decisions)).toBe(beforeDecisions)
  })

  it('adds matching in-menu not_applicable coordinates to live out-of-scope', () => {
    const spine = overlaySpine(['compose', 'consume'])
    const next = overlayAcceptedApplicability(spine, {
      q1: acceptedApplicability({ coord: CONSUME, decision: 'not_applicable' }),
    })
    expect(next['out-of-scope']).toEqual([{ kind: 'platform', token: CONSUME.token, mode: CONSUME.mode }])
    expect(next.platform_matrix).toEqual(spine.platform_matrix)
    expect(next).not.toHaveProperty('operator_overrides')
  })

  it('dedups out-of-scope entries and stamps matching expanded/dimension rows', () => {
    const spine = {
      ...overlaySpine(['compose', 'consume'], {
        'out-of-scope': [{ kind: 'platform', token: CONSUME.token, mode: CONSUME.mode }],
      }),
      expanded: [{ kind: 'platform', token: CONSUME.token, mode: CONSUME.mode, status: 'confirmed' }],
      dimensions: [{ token: CONSUME.token, mode: CONSUME.mode, status: 'unconfirmed' }],
    }
    const next = overlayAcceptedApplicability(spine, {
      q1: acceptedApplicability({ coord: CONSUME, decision: 'not_applicable' }),
    })
    expect(next['out-of-scope']).toEqual([{ kind: 'platform', token: CONSUME.token, mode: CONSUME.mode }])
    expect(next.expanded[0].status).toBe('out-of-scope')
    expect(next.dimensions[0].status).toBe('out-of-scope')
  })

  it('accepts choice impact not_applicable when closing_value is absent', () => {
    const spine = overlaySpine(['compose', 'consume'])
    const next = overlayAcceptedApplicability(spine, {
      q1: {
        ...acceptedApplicability({ coord: CONSUME, decision: 'not_applicable' }),
        closing_value: null,
      },
    })
    expect(next['out-of-scope']).toEqual([{ kind: 'platform', token: CONSUME.token, mode: CONSUME.mode }])
  })

  it('confirms a matching in-menu unconfirmed row for in_scope and does not invent coordinates', () => {
    const spine = {
      ...overlaySpine(['compose']),
      unconfirmed: [{ kind: 'platform', token: COMPOSE.token, mode: COMPOSE.mode, status: 'unconfirmed' }],
    }
    const next = overlayAcceptedApplicability(spine, {
      q1: acceptedApplicability({ coord: COMPOSE, decision: 'in_scope' }),
      q2: acceptedApplicability({ coord: CONSUME, decision: 'in_scope' }),
    })
    expect(next.unconfirmed[0].status).toBe('confirmed')
    expect(next.platform_matrix).toEqual([{ token: 'Overlay-Canvas', modes: ['compose'] }])
    expect(next.platform_matrix.some((entry) => (entry.modes || []).includes('consume'))).toBe(false)
  })
})
