import { describe, expect, it } from 'vitest'
import { isAbsolute } from 'node:path'
import { sanitizeObservationInput } from '../../lib/observation-prompt.mjs'
import { validateObservationBatch, validateObservationList } from '../../lib/observation-schema.mjs'
import { CONTEXTUAL_LABEL_ALLOWS, CONTEXTUAL_LABEL_REJECTS } from '../observation-spawn-fixtures.mjs'

const validDocument = () => ({
  schemaVersion: 'customer-defect-triage/observation-result/v1', runId: 'run-1', modelCallId: 'call-1',
  issueFingerprint: 'f'.repeat(64), issueKey: 'BCDA-10700', lifecycleGeneration: 1,
  sanitizedInputHash: 'a'.repeat(64), promptHash: 'b'.repeat(64), outputSchemaHash: 'c'.repeat(64), versionBundleId: 'd'.repeat(64), manifestHash: 'e'.repeat(64),
  resultPath: '/tmp/validated-result.json', requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
  observedProvider: 'codex', observedModel: 'gpt-5.6-terra', terminalDisposition: 'completed',
  observations: [{ evidenceId: 'comment-1', authorKind: 'human', sourceKind: 'jira_comment', createdAt: '2026-08-10T00:00:00.000Z', environment: 'customer', outcome: 'confirmed', confidence: 0.9, excerpt: 'Sanitized excerpt.' }],
  unresolvedQuestions: [],
})

describe('validateObservationBatch', () => {
  it('exports an immutable observation-list validator that permits repeated evidence identities', () => {
    const observations = [validDocument().observations[0], { ...validDocument().observations[0], outcome: 'information_requested' }]
    const validation = validateObservationList(observations)
    expect(validation).toEqual({ ok: true, errors: [], value: expect.any(Array) })
    expect(Object.isFrozen(validation.value)).toBe(true)
    expect(validation.value.map(({ evidenceId }) => evidenceId)).toEqual(['comment-1', 'comment-1'])
  })

  it('accepts an exactly-bound sanitized observation batch', () => {
    const result = validateObservationBatch({
      schemaVersion: 'customer-defect-triage/observation-result/v1',
      runId: 'run-1',
      modelCallId: 'call-1',
      issueFingerprint: 'f'.repeat(64),
      issueKey: 'BCDA-10700',
      lifecycleGeneration: 1,
      sanitizedInputHash: 'a'.repeat(64),
      promptHash: 'b'.repeat(64),
      outputSchemaHash: 'c'.repeat(64),
      versionBundleId: 'd'.repeat(64),
      manifestHash: 'e'.repeat(64), resultPath: '/tmp/validated-result.json',
      requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
      observedProvider: 'codex', observedModel: 'gpt-5.6-terra', terminalDisposition: 'completed',
      observations: [{
        evidenceId: 'comment-1',
        authorKind: 'human',
        sourceKind: 'jira_comment',
        createdAt: '2026-08-10T00:00:00.000Z',
        environment: 'customer',
        outcome: 'confirmed',
        confidence: 0.9,
        excerpt: 'Reproduced in the customer environment.',
      }],
      unresolvedQuestions: [],
    })

    expect(result).toEqual({ ok: true, errors: [], value: expect.any(Object) })
  })

  it('rejects a result whose evidence is not in the manifest binding without treating the binding list as a document field', () => {
    const document = validDocument()
    document.observations[0].evidenceId = 'unexpected'
    const result = validateObservationBatch(document, { evidenceIds: ['comment-1'] })

    expect(result).toEqual({ ok: false, errors: ['EVIDENCE_ID_SET_MISMATCH'] })
  })

  it.each(['runId', 'modelCallId', 'issueFingerprint', 'issueKey', 'lifecycleGeneration', 'sanitizedInputHash', 'promptHash', 'outputSchemaHash', 'versionBundleId', 'manifestHash', 'resultPath', 'requestedProvider', 'requestedModel', 'requestedReasoning', 'observedProvider', 'observedModel', 'terminalDisposition'])(
    'rejects a stale or conflicting %s binding', (key) => {
      const document = validDocument()
      const result = validateObservationBatch(document, { [key]: key === 'lifecycleGeneration' ? 2 : '/tmp/different.json' })
      expect(result).toEqual({ ok: false, errors: [`BINDING_MISMATCH:${key}`] })
    },
  )

  it.each([
    ['unknown document key', (document) => ({ ...document, unsafe: true })],
    ['unknown observation key', (document) => ({ ...document, observations: [{ ...document.observations[0], rawBody: 'forbidden' }] })],
    ['overlong excerpt', (document) => ({ ...document, observations: [{ ...document.observations[0], excerpt: 'x'.repeat(241) }] })],
    ['invalid timestamp', (document) => ({ ...document, observations: [{ ...document.observations[0], createdAt: 'not-a-timestamp' }] })],
    ['unsanitized question', (document) => ({ ...document, unresolvedQuestions: ['token=secret'] })],
  ])('rejects %s', (_name, mutate) => {
    expect(validateObservationBatch(mutate(validDocument()))).toEqual({ ok: false, errors: expect.any(Array) })
  })

  it.each([
    ['outcome', 'outcome', 'not-an-outcome'], ['authorKind', 'authorKind', 'display-name'], ['sourceKind', 'sourceKind', 'raw_jira'],
    ['confidence above maximum', 'confidence', 1.01], ['confidence below minimum', 'confidence', -0.01],
  ])('rejects invalid %s', (title, key, value) => {
    const document = validDocument()
    document.observations[0][key] = value
    expect(validateObservationBatch(document)).toEqual({ ok: false, errors: ['INVALID_OBSERVATION_BATCH'] })
  })

  it('accepts an explicitly unknown timestamp as null', () => {
    const document = validDocument()
    document.observations[0].createdAt = null
    expect(validateObservationBatch(document)).toEqual({ ok: true, errors: [], value: document })
  })

  it('exposes an absolute result path for the later manifest-result binding seam', () => {
    expect(isAbsolute(validDocument().resultPath)).toBe(true)
  })

  it.each(['reasoning: hidden chain-of-thought', 'body: raw customer prose', 'displayName: Jane Doe', 'avatar: raw identity'])
  ('rejects forbidden prose labels in model free text: %s', (text) => {
    const document = validDocument()
    document.observations[0].excerpt = text
    expect(validateObservationBatch(document)).toEqual({ ok: false, errors: ['INVALID_OBSERVATION_BATCH'] })
  })

  it.each([
    'body=raw', 'body : raw', 'display_name: Jane Doe', 'display-name=Jane Doe', 'description: raw',
    'raw jira: payload', 'copied raw Jira payload', 'raw_customer=payload', 'raw customer record', 'customer identity: Jane Doe', 'reasoning = hidden',
    'chain of thought: hidden', 'private chain_of_thought follows', 'Authorization: Bearer secret', 'Bearer secret', 'Cookie=session',
    'Set-Cookie=session', 'api-key=secret', 'token: secret', 'password=secret', 'secret: value',
    'session_id=abc', 'session IDs: abc', 'api key: secret', 'https://example.invalid/path?token=secret', 'person@example.com', 'SN123456',
  ])('rejects separator and spelling variants in result free text: %s', (text) => {
    const document = validDocument()
    document.observations[0].excerpt = text
    expect(validateObservationBatch(document)).toEqual({ ok: false, errors: ['INVALID_OBSERVATION_BATCH'] })
  })

  it.each(CONTEXTUAL_LABEL_REJECTS)('rejects contextual result fields: %s', (text) => {
    const document = validDocument()
    document.observations[0].excerpt = text
    expect(validateObservationBatch(document)).toEqual({ ok: false, errors: ['INVALID_OBSERVATION_BATCH'] })
  })

  it.each(CONTEXTUAL_LABEL_ALLOWS)
  ('allows legitimate result prose: %s', (text) => {
    const document = validDocument()
    document.observations[0].excerpt = text
    expect(validateObservationBatch(document)).toEqual({ ok: true, errors: [], value: expect.any(Object) })
  })

  it('retains ordinary sanitized prose without a forbidden label', () => {
    const document = validDocument()
    document.observations[0].excerpt = 'Reproduced in the customer environment.'
    expect(validateObservationBatch(document)).toEqual({ ok: true, errors: [], value: expect.any(Object) })
  })

  it('requires the expected evidence set exactly once and returns an immutable snapshot', () => {
    const document = validDocument()
    document.observations.push({ ...document.observations[0], evidenceId: 'comment-2' })
    const incomplete = validateObservationBatch(document, { evidenceIds: ['comment-1', 'comment-2', 'comment-3'] })
    expect(incomplete).toEqual({ ok: false, errors: ['EVIDENCE_ID_SET_MISMATCH'] })
    const valid = validateObservationBatch(validDocument(), { evidenceIds: ['comment-1'] })
    expect(Object.isFrozen(valid.value)).toBe(true)
    expect(() => { valid.value.issueKey = 'BCDA-99999' }).toThrow()
  })

  it('allows repeated observations for one evidence ID while requiring the complete distinct ID set', () => {
    const document = validDocument()
    document.observations.push({ ...document.observations[0], outcome: 'information_requested' })
    expect(validateObservationBatch(document, { evidenceIds: ['comment-1'] })).toEqual({ ok: true, errors: [], value: expect.any(Object) })
    expect(validateObservationBatch(validDocument(), { evidenceIds: ['comment-1', 'comment-1'] }))
      .toEqual({ ok: false, errors: ['INVALID_EXPECTED_EVIDENCE_IDS'] })
  })

  it('rejects a non-SHA-256 issue fingerprint before binding comparisons', () => {
    const document = validDocument()
    document.issueFingerprint = 'fingerprint-1'
    expect(validateObservationBatch(document)).toEqual({ ok: false, errors: ['INVALID_BINDING_FIELDS'] })
  })

  it('uses the same author/source/timestamp and prose contract as prompt sanitization', () => {
    const input = { issueKey: 'BCDA-10700', evidence: [{ evidenceId: 'comment-1', authorKind: 'human', sourceKind: 'jira_comment', createdAt: null, environment: 'customer', excerpt: 'Sanitized excerpt.' }] }
    expect(sanitizeObservationInput(input)).toEqual(input)
    const document = validDocument()
    document.unresolvedQuestions = ['reasoning: hidden chain-of-thought']
    expect(validateObservationBatch(document)).toEqual({ ok: false, errors: ['INVALID_OBSERVATION_BATCH'] })
  })
})
