import { describe, expect, it } from 'vitest'
import { buildAttemptEvidence } from '../lib/attempt-evidence.mjs'
import { canonicalJson } from '../lib/canonical-json.mjs'
import { sha256 } from '../lib/sha256.mjs'
import { RATE_CARD, createObservationFacts } from './observation-resume-fixtures.mjs'

describe('buildAttemptEvidence', () => {
  it('binds one completed receipt to its Task 2.3 manifest/result facts and independent token classes', async () => {
    const { manifest, result, receipt, versionBundle } = await createObservationFacts()
    const evidence = buildAttemptEvidence({ manifest, result, receipt, rateCard: RATE_CARD, versionBundle })

    expect(evidence).toMatchObject({ status: 'completed', attemptId: 'attempt-1', billedCostUsd: null, estimatedCostUsd: 0.000192 })
    expect(evidence.tokens).toEqual({ inputTokens: 100, cachedInputTokens: 20, outputTokens: 30, reasoningTokens: 10 })
    expect(Object.isFrozen(evidence)).toBe(true)
  })

  it('requires the exact validated version bundle bound by the manifest', async () => {
    const facts = await createObservationFacts()
    const { versionBundle: _versionBundle, ...withoutBundle } = facts

    expect(() => buildAttemptEvidence({ ...withoutBundle, rateCard: RATE_CARD })).toThrow('INVALID_VERSION_BUNDLE')
  })

  it('rejects an empty result when the manifest binds evidence IDs', async () => {
    const facts = await createObservationFacts()
    facts.result = { ...facts.result, observations: [] }
    facts.receipt = { ...facts.receipt, resultHash: sha256(canonicalJson(facts.result)) }

    expect(() => buildAttemptEvidence({ ...facts, rateCard: RATE_CARD, versionBundle: facts.versionBundle })).toThrow('EVIDENCE_ID_SET_MISMATCH')
  })

  it.each([
    ['result hash', (facts) => { facts.receipt.resultHash = 'a'.repeat(64) }, 'RESULT_HASH_MISMATCH'],
    ['provider', (facts) => { facts.receipt.observedProvider = 'other' }, 'OBSERVED_IDENTITY_MISMATCH'],
    ['model', (facts) => { facts.receipt.observedModel = 'other' }, 'OBSERVED_IDENTITY_MISMATCH'],
    ['reasoning', (facts) => { facts.receipt.observedReasoning = 'high' }, 'OBSERVED_IDENTITY_MISMATCH'],
    ['extra receipt key', (facts) => { facts.receipt.unsafe = true }, 'INVALID_ATTEMPT_EVIDENCE'],
    ['extra manifest key', (facts) => { facts.manifest = { ...facts.manifest, unsafe: true } }, 'INVALID_OBSERVATION_MANIFEST'],
    ['relative receipt result path', (facts) => { facts.receipt.resultPath = 'result.json' }, 'INVALID_ATTEMPT_EVIDENCE'],
    ['unknown terminal attempt state', (facts) => { facts.receipt.attemptStatus = 'fallback' }, 'INVALID_ATTEMPT_EVIDENCE'],
  ])('fails closed for a stale or conflicting receipt %s', async (_name, mutate, message) => {
    const facts = await createObservationFacts()
    mutate(facts)
    expect(() => buildAttemptEvidence({ ...facts, rateCard: RATE_CARD, versionBundle: facts.versionBundle })).toThrow(message)
  })

  it('preserves an unmeasurable class as null with its explicit reason', async () => {
    const facts = await createObservationFacts()
    facts.receipt.tokens.reasoningTokens = { value: null, reason: 'provider_did_not_report', source: 'unavailable' }
    const evidence = buildAttemptEvidence({ ...facts, rateCard: RATE_CARD, versionBundle: facts.versionBundle })

    expect(evidence).toMatchObject({ estimatedCostUsd: null, billedCostUsd: null, costReason: 'UNMEASURABLE_TOKENS' })
    expect(evidence.tokens.reasoningTokens).toBeNull()
  })

  it.each([
    ['measured value with unavailable source', { value: 1, reason: null, source: 'unavailable' }],
    ['null value with provider source', { value: null, reason: 'provider_did_not_report', source: 'provider_usage' }],
    ['measured value with unmeasurable reason', { value: 1, reason: 'timeout', source: 'provider_usage' }],
  ])('rejects crossed token evidence: %s', async (_name, token) => {
    const facts = await createObservationFacts()
    facts.receipt.tokens.inputTokens = token

    expect(() => buildAttemptEvidence({ ...facts, rateCard: RATE_CARD, versionBundle: facts.versionBundle })).toThrow('INVALID_ATTEMPT_EVIDENCE')
  })

  it('rejects execution timing that conflicts with its bound start/end timestamps', async () => {
    const facts = await createObservationFacts()
    facts.receipt.timing = { queuedMs: 5, executionElapsedMs: 1, resumeElapsedMs: 4, totalElapsedMs: 10 }

    expect(() => buildAttemptEvidence({ ...facts, rateCard: RATE_CARD, versionBundle: facts.versionBundle })).toThrow('INVALID_ATTEMPT_EVIDENCE')
  })

  it('accepts only explicit timing derivation evidence', async () => {
    const facts = await createObservationFacts()
    facts.receipt.timingEvidence = { executionSource: 'bound_timestamps', queuedSource: 'adapter_measurement', resumeSource: 'adapter_measurement' }

    expect(buildAttemptEvidence({ ...facts, rateCard: RATE_CARD, versionBundle: facts.versionBundle }).timing).toEqual(facts.receipt.timing)
  })

  it('does not estimate when token-source semantics differ between required classes', async () => {
    const facts = await createObservationFacts()
    facts.receipt.tokens.cachedInputTokens.source = 'adapter_measurement'
    const evidence = buildAttemptEvidence({ ...facts, rateCard: RATE_CARD, versionBundle: facts.versionBundle })

    expect(evidence).toMatchObject({ estimatedCostUsd: null, costReason: 'RATE_CARD_TOKEN_SOURCE_MISMATCH' })
  })

  it('returns a recursively immutable snapshot without mutating caller facts', async () => {
    const facts = await createObservationFacts()
    const before = JSON.stringify(facts)
    const evidence = buildAttemptEvidence({ ...facts, rateCard: RATE_CARD, versionBundle: facts.versionBundle })

    expect(JSON.stringify(facts)).toBe(before)
    expect(Object.isFrozen(evidence.timing)).toBe(true)
    expect(Object.isFrozen(evidence.tokenEvidence.reasoningTokens)).toBe(true)
  })
})
