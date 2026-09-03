import { describe, expect, it } from 'vitest'
import { keepAskedItems } from '../../lib/clarification/keepAsked.mjs'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { overlaySpine, proposal } from './fixtures.mjs'

const FEATURE = 'WIDGET-1'
const ASKED_AT = '2026-09-02T12:00:00Z'

function twoItemPacket() {
  return buildClarificationPacket({
    featureId: FEATURE,
    askedAt: ASKED_AT,
    proposals: [proposal({ proposed_closing_values: [] })],
    spine: overlaySpine(['compose', 'consume']),
    featureType: 'enhancement',
    legacyReference: null,
  }).packet
}

function closingChoice(item) {
  return item.choices.find((choice) => choice.closing_value)
}

function acceptedFromItem(item, overrides = {}) {
  const choice = closingChoice(item)
  return {
    question_id: item.question_id,
    claim_statement: item.claim_statement,
    evidence_refs: (item.evidence_refs || []).map((ref) => ({ ...ref })),
    status: 'accepted',
    selected_choice_id: choice.choice_id,
    ...overrides,
  }
}

describe('keepAskedItems', () => {
  it('keeps items with no decision and does not mutate arguments', () => {
    const items = twoItemPacket().items
    const beforeItems = JSON.stringify(items)
    const decisions = {}
    const remaining = keepAskedItems(items, decisions)
    expect(remaining.map((item) => item.question_id)).toEqual(items.map((item) => item.question_id))
    expect(remaining).not.toBe(items)
    expect(JSON.stringify(items)).toBe(beforeItems)
    expect(decisions).toEqual({})
  })

  it('drops accepted and vacated rows whose bindings still match', () => {
    const items = twoItemPacket().items
    const [applicability, transition] = [
      items.find((item) => item.implicated_property === 'applicability'),
      items.find((item) => item.implicated_property === 'expected_transition'),
    ]
    const remaining = keepAskedItems(items, {
      [applicability.question_id]: acceptedFromItem(applicability),
      [transition.question_id]: acceptedFromItem(transition, { status: 'vacated' }),
    })
    expect(remaining).toEqual([])
  })

  it('keeps an accepted row when bindings no longer match', () => {
    const items = twoItemPacket().items
    const transition = items.find((item) => item.implicated_property === 'expected_transition')
    const remaining = keepAskedItems(items, {
      [transition.question_id]: acceptedFromItem(transition, { claim_statement: 'stale evidence binding' }),
    })
    expect(remaining.map((item) => item.question_id)).toContain(transition.question_id)
  })

  it('keeps a previously accepted id after it is reopened', () => {
    const items = twoItemPacket().items
    const transition = items.find((item) => item.implicated_property === 'expected_transition')
    const remaining = keepAskedItems(items, {
      [transition.question_id]: { ...acceptedFromItem(transition), status: 'open', selected_choice_id: null },
    })
    expect(remaining.map((item) => item.question_id)).toContain(transition.question_id)
  })
})
