import { describe, it, expect } from 'vitest'
import { deriveItemStatus } from '../../lib/clarification/status.mjs'

const CHOICES = Object.freeze([
  { choice_id: 'ch_appear1', closing_value: { relation: 'appear' }, impact: 'executable' },
  { choice_id: 'other', closing_value: null, impact: null },
  { choice_id: 'unknown', closing_value: null, impact: null },
  { choice_id: 'reject_question', closing_value: null, impact: null },
])

function item(overrides = {}) {
  return {
    implicated_property: 'expected_transition',
    choices: CHOICES,
    selected_choice_id: null,
    other_payload: null,
    decision_basis: null,
    responder: null,
    role: null,
    answered_at: null,
    reject_reason_kind: null,
    split_coordinates: null,
    ...overrides,
  }
}

const ENVELOPE = Object.freeze({
  decision_basis: 'Matches the cited intended requirement',
  responder: 'Ada',
  role: 'QA',
  answered_at: '2026-09-02T12:00:00Z',
})

describe('deriveItemStatus', () => {
  it('is open when no selection is present', () => {
    expect(deriveItemStatus(item())).toBe('open')
  })

  it('does not close on unknown or reject_question even with a complete envelope', () => {
    expect(deriveItemStatus(item({ selected_choice_id: 'unknown', ...ENVELOPE }))).toBe('unknown')
    expect(deriveItemStatus(item({
      selected_choice_id: 'reject_question',
      reject_reason_kind: 'wrong_property',
      ...ENVELOPE,
    }))).toBe('rejected_question')
  })

  it('is invalid when a selection is present but completeness fails', () => {
    expect(deriveItemStatus(item({ selected_choice_id: 'ch_appear1' }))).toBe('invalid')
    expect(deriveItemStatus(item({
      selected_choice_id: 'other',
      other_payload: 'still shows',
    }))).toBe('invalid')
    expect(deriveItemStatus(item({
      selected_choice_id: 'other',
      other_payload: null,
      ...ENVELOPE,
    }))).toBe('invalid')
    expect(deriveItemStatus(item({
      selected_choice_id: 'other',
      other_payload: '',
      ...ENVELOPE,
    }))).toBe('invalid')
    expect(deriveItemStatus(item({
      selected_choice_id: 'reject_question',
      reject_reason_kind: 'must_split',
      split_coordinates: [],
      ...ENVELOPE,
    }))).toBe('invalid')
  })

  it('is accepted for a complete closing answer and stale when bindings no longer match', () => {
    expect(deriveItemStatus(item({ selected_choice_id: 'ch_appear1', ...ENVELOPE }))).toBe('accepted')
    expect(deriveItemStatus(item({
      selected_choice_id: 'other',
      other_payload: 'still shows',
      ...ENVELOPE,
    }))).toBe('accepted')
    expect(deriveItemStatus(item({
      selected_choice_id: 'other',
      other_payload: { relation: 'fade-then-hold' },
      ...ENVELOPE,
    }))).toBe('accepted')
    expect(deriveItemStatus(
      item({ selected_choice_id: 'ch_appear1', ...ENVELOPE }),
      { previousStatus: 'accepted', bindingsMatch: false },
    )).toBe('stale')
  })
})
