import { createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { MACHINE_OWNED_KEYS, USER_OWNED_KEYS } from '../../lib/clarification/schema.mjs'
import { canonicalJson } from '../../lib/clarification/identity.mjs'
import {
  packetDigest,
  questionSidePacket,
  rowFingerprint,
} from '../../lib/clarification/digest.mjs'
import { overlaySpine, proposal } from './fixtures.mjs'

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
  }).packet
}

describe('questionSidePacket', () => {
  it('keeps schema, feature, asked_at, and machine-owned item keys only', () => {
    const packet = packetFor([proposal({ proposed_closing_values: [] })])
    const questionSide = questionSidePacket(packet)
    expect(questionSide).toEqual({
      schema_version: packet.schema_version,
      feature_id: packet.feature_id,
      asked_at: packet.asked_at,
      items: packet.items.map((item) => (
        Object.fromEntries(MACHINE_OWNED_KEYS.map((key) => [key, item[key]]))
      )),
    })
    expect(questionSide.items[0]).not.toHaveProperty('status')
    for (const key of USER_OWNED_KEYS) {
      expect(questionSide.items[0]).not.toHaveProperty(key)
    }
  })
})

describe('packetDigest', () => {
  it('is the full sha256 of canonical question-side JSON and ignores the user envelope', () => {
    const packet = packetFor([proposal({ proposed_closing_values: [] })])
    const expected = createHash('sha256')
      .update(canonicalJson(questionSidePacket(packet)))
      .digest('hex')
    expect(packetDigest(packet)).toBe(expected)
    expect(packetDigest(packet)).toMatch(/^[0-9a-f]{64}$/)

    const stamped = {
      ...packet,
      items: packet.items.map((item) => ({
        ...item,
        selected_choice_id: 'appear',
        responder: 'Ada',
        role: 'QA',
        answered_at: ASKED_AT,
        decision_basis: 'inline-ingest: selected appear',
        status: 'accepted',
      })),
    }
    expect(packetDigest(stamped)).toBe(packetDigest(packet))
  })
})

describe('rowFingerprint', () => {
  it('hashes identity, choice ids, evidence sha256s, and question text', () => {
    const packet = packetFor([proposal({ proposed_closing_values: [] })])
    const item = packet.items[0]
    const expected = createHash('sha256').update(canonicalJson({
      claim_key: item.claim_key,
      choices: item.choices.map((choice) => choice.choice_id),
      evidence: item.evidence_refs.map((ref) => ref.sha256),
      implicated_property: item.implicated_property,
      question_id: item.question_id,
      question_text: item.question_text,
    })).digest('hex')
    expect(rowFingerprint(item)).toBe(expected)
  })
})
