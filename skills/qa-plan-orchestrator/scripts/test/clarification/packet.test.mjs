import { describe, it, expect } from 'vitest'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { SCHEMA_VERSION } from '../../lib/clarification/schema.mjs'
import {
  COMPOSE,
  HASH,
  closedCoreProposals,
  overlaySpine,
  proposal,
} from './fixtures.mjs'

const ASKED_AT = '2026-09-02T12:00:00Z'

function packetFor(proposals, extras = {}) {
  return buildClarificationPacket({
    featureId: 'WIDGET-1',
    askedAt: ASKED_AT,
    proposals,
    spine: overlaySpine(['compose']),
    featureType: 'enhancement',
    legacyReference: null,
    ...extras,
  })
}

describe('buildClarificationPacket', () => {
  it('emits schema_version qa-clarification/v1 and proceed when unique intended-requirement values close cores', () => {
    const { packet, proceed } = packetFor(closedCoreProposals())
    expect(packet.schema_version).toBe(SCHEMA_VERSION)
    expect(packet.feature_id).toBe('WIDGET-1')
    expect(packet.asked_at).toBe(ASKED_AT)
    expect(proceed).toBe(true)
    expect(packet.items).toEqual([])
  })

  it('treats an invalid expected_transition payload as a requirement gap, not a closed oracle', () => {
    const { packet, proceed } = packetFor([
      proposal({
        proposed_closing_values: [{ closing_value: 'still shows', evidence_index: 0 }],
      }),
    ])
    expect(proceed).toBe(false)
    expect(packet.items.map((item) => item.implicated_property)).toContain('expected_transition')
    expect(packet.items[0].kind).toBe('requirement_gap')
    expect(packet.items[0].blocking).toBe(true)
    expect(packet.items[0].status).toBe('open')
    expect(packet.items[0].selected_choice_id).toBeNull()
    expect(packet.items[0].recommended_choice_id).toBe('unknown')
    expect(packet.items[0].recommendation_rationale).not.toMatch(/first executable/i)
  })

  it('treats a unique jira-cited still-shows slug as a requirement gap, not a closed oracle', () => {
    const { packet, proceed } = packetFor([
      proposal({
        proposed_closing_values: [{ closing_value: { relation: 'still-shows' }, evidence_index: 0 }],
      }),
    ])
    expect(proceed).toBe(false)
    expect(packet.items).toHaveLength(1)
    expect(packet.items[0].kind).toBe('requirement_gap')
    expect(packet.items[0].implicated_property).toBe('expected_transition')
    expect(packet.items[0].recommended_choice_id).toBe('unknown')
  })

  it('never includes documentation, exploratory, or feasibility proposals in packet items', () => {
    const { packet, proceed } = packetFor([
      proposal({ kind: 'documentation_weakness' }),
      proposal({ kind: 'exploratory_unknown' }),
      proposal({ kind: 'execution_feasibility' }),
    ])
    expect(proceed).toBe(true)
    expect(packet.items).toEqual([])
  })

  it('asks a cited extra and drops an uncited extra', () => {
    const cited = packetFor([
      proposal({
        implicated_property: 'permissions',
        implication_citation: true,
        proposed_closing_values: [],
        question_text: 'Which role is allowed?',
        claim_statement: 'Editor access is implicated.',
      }),
    ])
    const uncited = packetFor([
      proposal({
        implicated_property: 'permissions',
        implication_citation: false,
        proposed_closing_values: [],
      }),
    ])
    expect(cited.proceed).toBe(false)
    expect(cited.packet.items.map((item) => item.implicated_property)).toEqual(['permissions'])
    expect(uncited.proceed).toBe(true)
    expect(uncited.packet.items).toEqual([])
  })

  it('asks applicability for a silent in-menu mode', () => {
    const { packet, proceed } = packetFor(
      [proposal({ coverage_coordinates: [{ ...COMPOSE }] })],
      { spine: overlaySpine(['compose', 'consume']) },
    )
    expect(proceed).toBe(false)
    expect(packet.items.some((item) => item.implicated_property === 'applicability')).toBe(true)
  })

  it('cannot proceed as closed executable for unconfirmed or provisional expected', () => {
    const unconfirmed = packetFor([proposal({ spine_row_status: 'unconfirmed' })])
    const provisional = packetFor([proposal({ provisional_executable: true })])
    expect(unconfirmed.proceed).toBe(false)
    expect(unconfirmed.packet.items[0].kind).toBe('requirement_gap')
    expect(provisional.proceed).toBe(false)
    expect(provisional.packet.items[0].kind).toBe('requirement_gap')
  })

  it('merges by identity and flips kind to contradictory_evidence when a second closing value appears', () => {
    const first = proposal()
    const second = proposal({
      evidence_refs: [
        first.evidence_refs[0],
        {
          source_kind: 'confluence',
          locator: 'https://wiki.example/clock',
          quote: 'Clock label remains visible',
          sha256: HASH.confluence,
          role: 'closing_candidate',
        },
      ],
      proposed_closing_values: [{ closing_value: { relation: 'remain-visible' }, evidence_index: 1 }],
    })
    const { packet, proceed } = packetFor([first, second])
    expect(proceed).toBe(false)
    expect(packet.items).toHaveLength(1)
    expect(packet.items[0].kind).toBe('contradictory_evidence')
    expect(packet.items[0].contradiction_pairs.length).toBeGreaterThan(0)
  })

  it('puts reserved choices on asked items and omits other for applicability', () => {
    const { packet } = packetFor([
      proposal({
        implicated_property: 'precondition',
        proposed_closing_values: [],
        question_text: 'What is the precondition?',
        claim_statement: 'A precondition is required.',
      }),
    ], { spine: overlaySpine(['compose', 'consume']) })
    const precondition = packet.items.find((item) => item.implicated_property === 'precondition')
    const applicability = packet.items.find((item) => item.implicated_property === 'applicability')
    const ids = (item) => item.choices.map((choice) => choice.choice_id)
    expect(ids(precondition)).toEqual(expect.arrayContaining(['unknown', 'other', 'reject_question']))
    expect(ids(applicability)).toEqual(expect.arrayContaining(['unknown', 'reject_question']))
    expect(ids(applicability)).not.toContain('other')
    expect(precondition.recommended_choice_id).toBe('unknown')
    expect(precondition.recommendation_rationale).toMatch(/omitted/i)
  })
})
