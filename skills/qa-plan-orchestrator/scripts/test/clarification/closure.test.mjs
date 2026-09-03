import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  CLOSURE_CLAIM_KEYS,
  CLOSURE_FILENAME,
  CLOSURE_PROPERTY_KEYS,
  CLOSURE_SCHEMA_VERSION,
  CLOSURE_TOP_LEVEL_KEYS,
  buildClarificationClosure,
  clarificationDigest,
  evidenceBindingSha256,
  validateClarificationClosure,
} from '../../lib/clarification/closure.mjs'
import { canonicalJson } from '../../lib/clarification/identity.mjs'

const NOW = '2026-09-03T12:00:00Z'
const PLAN_SHA = 'a'.repeat(64)
const CLAIMS = Object.freeze([
  {
    claim_key: 'trc_e6f575c3',
    covering_kind: 'executable',
    covering_ids: ['req_aaaabbbb'],
    expected_sha256: 'b'.repeat(64),
    properties: [
      {
        implicated_property: 'expected_transition',
        question_id: null,
        closure_kind: 'source_evidence',
        closing_value: { relation: 'appear' },
        evidence_binding_sha256: 'c'.repeat(64),
      },
    ],
  },
])

describe('clarification closure envelope', () => {
  it('pins schema version, filename, and exact keys', () => {
    expect(CLOSURE_SCHEMA_VERSION).toBe('qa-clarification-closure/v1')
    expect(CLOSURE_FILENAME).toBe('qa_clarification_closure.json')
    expect([...CLOSURE_TOP_LEVEL_KEYS]).toEqual([
      'schema_version', 'feature_id', 'plan_sha256', 'status', 'closed_at',
      'clarification_sha256', 'claims',
    ])
    expect([...CLOSURE_CLAIM_KEYS]).toEqual([
      'claim_key', 'covering_kind', 'covering_ids', 'expected_sha256', 'properties',
    ])
    expect([...CLOSURE_PROPERTY_KEYS]).toEqual([
      'implicated_property', 'question_id', 'closure_kind', 'closing_value',
      'evidence_binding_sha256',
    ])
  })

  it('digests canonical JSON of claims and ignores closed_at', () => {
    const digest = clarificationDigest(CLAIMS)
    expect(digest).toBe(createHash('sha256').update(canonicalJson(CLAIMS)).digest('hex'))
    const first = buildClarificationClosure({
      featureId: 'WIDGET-1', planSha256: PLAN_SHA, claims: CLAIMS, now: NOW,
    })
    const later = buildClarificationClosure({
      featureId: 'WIDGET-1', planSha256: PLAN_SHA, claims: CLAIMS, now: '2026-09-03T13:00:00Z',
    })
    expect(first.clarification_sha256).toBe(digest)
    expect(later.clarification_sha256).toBe(digest)
    expect(first.closed_at).toBe(NOW)
    expect(later.closed_at).toBe('2026-09-03T13:00:00Z')
    expect(first.status).toBe('closed')
    expect(Object.keys(first)).toEqual([...CLOSURE_TOP_LEVEL_KEYS])
  })

  it('emits empty claims and the empty digest for vacuous publication', () => {
    const closure = buildClarificationClosure({
      featureId: 'WIDGET-1', planSha256: PLAN_SHA, claims: [], now: NOW,
    })
    expect(closure.claims).toEqual([])
    expect(closure.clarification_sha256).toBe(clarificationDigest([]))
    expect(validateClarificationClosure(closure)).toEqual({ ok: true, failures: [] })
  })

  it('hashes sorted evidence_ref identities for a property binding', () => {
    const refs = [
      { source_kind: 'jira', locator: 'WIDGET-1', sha256: '11'.repeat(32), quote: 'later' },
      { source_kind: 'confluence', locator: 'page-1', sha256: '22'.repeat(32), quote: 'first' },
    ]
    const hashed = evidenceBindingSha256(refs)
    const identities = [
      { locator: 'page-1', sha256: '22'.repeat(32), source_kind: 'confluence' },
      { locator: 'WIDGET-1', sha256: '11'.repeat(32), source_kind: 'jira' },
    ]
    expect(hashed).toBe(createHash('sha256').update(canonicalJson(identities)).digest('hex'))
  })

  it('rejects extra envelope keys and non-closed publication status', () => {
    const closure = buildClarificationClosure({
      featureId: 'WIDGET-1', planSha256: PLAN_SHA, claims: [], now: NOW,
    })
    expect(validateClarificationClosure({ ...closure, responder: 'qa' }).ok).toBe(false)
    expect(validateClarificationClosure({ ...closure, status: 'unresolved' }).ok).toBe(false)
  })
})
