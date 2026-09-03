import { describe, it, expect } from 'vitest'
import {
  canonicalJson,
  claimKeyFor,
  questionIdFor,
  choiceIdFor,
  triggerIdentity,
  affectedPropertyIdentity,
} from '../../lib/clarification/identity.mjs'

const COORD_A = Object.freeze({ kind: 'platform', token: 'Overlay-Canvas', mode: 'compose' })
const COORD_B = Object.freeze({ kind: 'platform', token: 'Overlay-Canvas', mode: 'consume' })

describe('canonicalJson', () => {
  it('sorts object keys without lowercasing slugs or hashes', () => {
    const hashed = canonicalJson({ z: 'Overlay-Canvas', a: 'AbCdef12' })
    expect(hashed).toBe('{"a":"AbCdef12","z":"Overlay-Canvas"}')
  })

  it('canonicalizes nested objects and arrays without reordering array items', () => {
    expect(canonicalJson({ b: [{ z: 1, a: 2 }], a: 0 })).toBe('{"a":0,"b":[{"a":2,"z":1}]}')
  })
})

describe('claimKeyFor', () => {
  const base = Object.freeze({
    coverage_coordinates: [COORD_A, COORD_B],
    trigger: ['bb'.repeat(32), 'aa'.repeat(32)],
    affected_property: 'clock_label',
  })

  it('mints trc_ plus 8 hex and is stable under coordinate/trigger reorder', () => {
    const a = claimKeyFor(base)
    const b = claimKeyFor({
      ...base,
      coverage_coordinates: [COORD_B, COORD_A],
      trigger: [...base.trigger].reverse(),
    })
    expect(a).toMatch(/^trc_[0-9a-f]{8}$/)
    expect(a).toBe(b)
  })

  it('does not lowercase platform tokens when hashing', () => {
    const upper = claimKeyFor({ ...base, coverage_coordinates: [COORD_A] })
    const lower = claimKeyFor({
      ...base,
      coverage_coordinates: [{ ...COORD_A, token: 'overlay-canvas' }],
    })
    expect(upper).not.toBe(lower)
  })

  it('changes when coordinates, trigger, or affected_property change', () => {
    const start = claimKeyFor(base)
    expect(claimKeyFor({ ...base, coverage_coordinates: [COORD_A] })).not.toBe(start)
    expect(claimKeyFor({ ...base, trigger: ['cc'.repeat(32)] })).not.toBe(start)
    expect(claimKeyFor({ ...base, affected_property: 'overlay_title' })).not.toBe(start)
  })

  it('ignores claim_statement and other non-identity fields passed through extras', () => {
    const a = claimKeyFor(base)
    const b = claimKeyFor({
      ...base,
      claim_statement: 'rewritten statement',
      question_text: 'rewritten question',
    })
    expect(a).toBe(b)
  })
})

describe('questionIdFor', () => {
  it('mints clq_ plus 8 hex from feature_id, claim_key, and implicated_property', () => {
    const claimKey = claimKeyFor({
      coverage_coordinates: [COORD_A],
      trigger: ['aa'.repeat(32)],
      affected_property: 'clock_label',
    })
    const id = questionIdFor({
      feature_id: 'WIDGET-1',
      claim_key: claimKey,
      implicated_property: 'expected_transition',
    })
    expect(id).toMatch(/^clq_[0-9a-f]{8}$/)
  })

  it('keeps claim_key when feature_id or implicated_property changes, but mints a new question_id', () => {
    const parts = {
      coverage_coordinates: [COORD_A],
      trigger: ['aa'.repeat(32)],
      affected_property: 'clock_label',
    }
    const claimKey = claimKeyFor(parts)
    const a = questionIdFor({
      feature_id: 'WIDGET-1',
      claim_key: claimKey,
      implicated_property: 'precondition',
    })
    const b = questionIdFor({
      feature_id: 'CLOCK-2',
      claim_key: claimKey,
      implicated_property: 'precondition',
    })
    const c = questionIdFor({
      feature_id: 'WIDGET-1',
      claim_key: claimKey,
      implicated_property: 'expected_transition',
    })
    expect(claimKeyFor(parts)).toBe(claimKey)
    expect(a).not.toBe(b)
    expect(a).not.toBe(c)
  })
})

describe('choiceIdFor', () => {
  it('uses reserved ids verbatim', () => {
    expect(choiceIdFor({ reservedId: 'unknown' })).toBe('unknown')
    expect(choiceIdFor({ reservedId: 'other' })).toBe('other')
    expect(choiceIdFor({ reservedId: 'reject_question' })).toBe('reject_question')
  })

  it('hashes implicated_property plus closing_value for non-reserved choices', () => {
    const id = choiceIdFor({
      implicated_property: 'expected_transition',
      closing_value: { relation: 'appear' },
    })
    expect(id).toMatch(/^ch_[0-9a-f]{8}$/)
    const same = choiceIdFor({
      implicated_property: 'expected_transition',
      closing_value: { relation: 'appear' },
    })
    expect(id).toBe(same)
  })
})

describe('triggerIdentity and affectedPropertyIdentity', () => {
  it('uses __missing__ only when that property is what is being asked', () => {
    expect(triggerIdentity('trigger_action', [])).toBe('__missing__')
    expect(triggerIdentity('precondition', [])).toEqual([])
    expect(triggerIdentity('precondition', ['bb'.repeat(32), 'aa'.repeat(32)])).toEqual([
      'aa'.repeat(32),
      'bb'.repeat(32),
    ])
    expect(affectedPropertyIdentity('affected_property', 'clock_label')).toBe('__missing__')
    expect(affectedPropertyIdentity('expected_transition', 'clock_label')).toBe('clock_label')
  })
})
