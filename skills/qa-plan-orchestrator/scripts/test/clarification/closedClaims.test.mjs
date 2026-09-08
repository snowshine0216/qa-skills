import { describe, expect, it } from 'vitest'
import { claimsFromProposals } from '../../lib/clarification/closedClaims.mjs'
import { claimKeyFor, identityFromProposal } from '../../lib/clarification/identity.mjs'
import { COMPOSE, CONSUME, HASH, REFERENT, closedCoreProposals, proposal } from './fixtures.mjs'

const FEATURE = 'WIDGET-1'
const COMPOSE_KEY = claimKeyFor({
  coverage_coordinates: [COMPOSE],
  trigger: [HASH.trigger],
  affected_property: 'clock_label',
})
const CONSUME_KEY = claimKeyFor({
  coverage_coordinates: [CONSUME],
  trigger: [HASH.trigger],
  affected_property: 'clock_label',
})

function emptyTriggerCore({ affected, label, referent }) {
  const shared = { trigger_ref_hashes: [], affected_property: affected }
  return [
    proposal({
      ...shared,
      implicated_property: 'trigger_action',
      proposed_closing_values: [{ closing_value: { statement: 'Open the widget' }, evidence_index: 0 }],
    }),
    proposal({
      ...shared,
      implicated_property: 'affected_property',
      proposed_closing_values: [{
        closing_value: { name: affected, label },
        evidence_index: 0,
      }],
    }),
    proposal({
      ...shared,
      implicated_property: 'expected_transition',
      proposed_closing_values: [{ closing_value: { relation: 'appear' }, evidence_index: 0 }],
    }),
    proposal({
      ...shared,
      implicated_property: 'observable_oracle',
      proposed_closing_values: [{ closing_value: { referent }, evidence_index: 0 }],
    }),
  ]
}

describe('claimsFromProposals', () => {
  it('groups source-closed cores onto one executable claim with null question ids', () => {
    const claims = claimsFromProposals(closedCoreProposals(), {}, FEATURE)
    expect(claims).toHaveLength(1)
    expect(claims[0].claim_key).toBe(COMPOSE_KEY)
    expect(claims[0].covering_kind).toBe('executable')
    expect(claims[0].unresolved).toBe(false)
    expect(claims[0].properties.every((row) => row.question_id === null)).toBe(true)
    expect(claims[0].properties.every((row) => row.closure_kind === 'source_evidence')).toBe(true)
    const transition = claims[0].properties.find((row) => row.implicated_property === 'expected_transition')
    expect(transition.closing_value).toEqual({ relation: 'appear' })
  })

  it('marks a requirement gap without an accepted decision unresolved', () => {
    const claims = claimsFromProposals([
      proposal({ proposed_closing_values: [] }),
    ], {}, FEATURE)
    expect(claims[0].unresolved).toBe(true)
  })

  it('records an accepted decision as clarification_decision with that question_id', () => {
    const gap = proposal({ proposed_closing_values: [] })
    const questionId = identityFromProposal(gap, FEATURE).question_id
    const claims = claimsFromProposals([
      ...closedCoreProposals().filter((row) => row.implicated_property !== 'expected_transition'),
      gap,
    ], {
      [questionId]: {
        question_id: questionId,
        implicated_property: 'expected_transition',
        status: 'accepted',
        selected_choice_id: 'ch_appear',
        closing_value: { relation: 'appear' },
      },
    }, FEATURE)
    const row = claims[0].properties.find((item) => item.implicated_property === 'expected_transition')
    expect(row.closure_kind).toBe('clarification_decision')
    expect(row.question_id).toBe(questionId)
    expect(row.closing_value).toEqual({ relation: 'appear' })
    expect(claims[0].unresolved).toBe(false)
  })

  it('treats overlay not_applicable as out_of_scope and vacates sibling properties', () => {
    const claims = claimsFromProposals([
      proposal({
        implicated_property: 'applicability',
        coverage_coordinates: [{ ...CONSUME }],
        proposed_closing_values: [{ closing_value: { decision: 'not_applicable' }, evidence_index: 0 }],
      }),
      proposal({
        coverage_coordinates: [{ ...CONSUME }],
        proposed_closing_values: [],
      }),
    ], {}, FEATURE)
    expect(claims[0].claim_key).toBe(CONSUME_KEY)
    expect(claims[0].covering_kind).toBe('out_of_scope')
    expect(claims[0].unresolved).toBe(false)
    const sibling = claims[0].properties.find((row) => row.implicated_property === 'expected_transition')
    expect(sibling.closure_kind).toBe('vacated')
    expect(sibling.closing_value).toBeNull()
  })

  it('splits source-closed cores at the same coordinates by affected_property name', () => {
    const overlayReferent = { kind: 'field', locator: 'overlay.title', label: 'Overlay title' }
    const claims = claimsFromProposals([
      ...emptyTriggerCore({ affected: 'clock_label', label: 'Clock label', referent: { ...REFERENT } }),
      ...emptyTriggerCore({ affected: 'overlay_title', label: 'Overlay title', referent: overlayReferent }),
    ], {}, FEATURE)
    expect(claims).toHaveLength(2)
    expect(claims.every((row) => row.unresolved === false)).toBe(true)
    expect(claims.every((row) => row.covering_kind === 'executable')).toBe(true)
    expect(claims.map((row) => row.claim_key).sort()).toEqual([
      claimKeyFor({ coverage_coordinates: [COMPOSE], trigger: [], affected_property: 'clock_label' }),
      claimKeyFor({ coverage_coordinates: [COMPOSE], trigger: [], affected_property: 'overlay_title' }),
    ].sort())
  })
})
