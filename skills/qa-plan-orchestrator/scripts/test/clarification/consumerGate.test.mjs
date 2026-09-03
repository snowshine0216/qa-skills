import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  buildClarificationClosure,
  clarificationDigest,
} from '../../lib/clarification/closure.mjs'
import {
  consumeClarificationClosure,
  legacyClarificationPermitted,
} from '../../lib/clarification/consumerGate.mjs'

const PLAN = '# WIDGET-1 — QA Plan (final)\n\nGeneric widget publish.\n'
const PLAN_BYTES = Buffer.from(PLAN)
const PLAN_SHA = createHash('sha256').update(PLAN_BYTES).digest('hex')
const NOW = '2026-09-03T12:00:00Z'

const closed = () => buildClarificationClosure({
  featureId: 'WIDGET-1',
  planSha256: PLAN_SHA,
  claims: [],
  now: NOW,
})

describe('legacyClarificationPermitted', () => {
  it('is true when --legacy-plan is set or QA_CLARIFICATION_LEGACY is 1', () => {
    expect(legacyClarificationPermitted({ flag: true, env: {} })).toBe(true)
    expect(legacyClarificationPermitted({ flag: false, env: { QA_CLARIFICATION_LEGACY: '1' } })).toBe(true)
    expect(legacyClarificationPermitted({ flag: false, env: { QA_CLARIFICATION_LEGACY: ' 1 ' } })).toBe(true)
  })

  it('is false for any other env value or unset flag', () => {
    expect(legacyClarificationPermitted({ flag: false, env: {} })).toBe(false)
    expect(legacyClarificationPermitted({ env: { QA_CLARIFICATION_LEGACY: 'true' } })).toBe(false)
    expect(legacyClarificationPermitted({ env: { QA_CLARIFICATION_LEGACY: '0' } })).toBe(false)
    expect(legacyClarificationPermitted({})).toBe(false)
  })
})

describe('consumeClarificationClosure', () => {
  it('permits a missing file only when the legacy switch is on', () => {
    expect(consumeClarificationClosure({
      present: false, closure: null, planBytes: PLAN_BYTES, legacyPermitted: true,
    })).toEqual({ ok: true, fallback: true, reason: 'legacy-absence' })
  })

  it('fails closed on missing modern closure', () => {
    const result = consumeClarificationClosure({
      present: false, closure: null, planBytes: PLAN_BYTES, legacyPermitted: false,
    })
    expect(result.ok).toBe(false)
    expect(result.fallback).toBe(false)
    expect(result.error.code).toBe('CLARIFICATION_CLOSURE_MISSING')
  })

  it('requires an explicit present boolean', () => {
    expect(() => consumeClarificationClosure({
      closure: null, planBytes: PLAN_BYTES, legacyPermitted: true,
    })).toThrow(/explicit present boolean/)
  })

  it.each([
    ['null', null],
    ['false', false],
    ['array', []],
  ])('never treats a present %s payload as legacy-absence', (_label, closure) => {
    const result = consumeClarificationClosure({
      present: true,
      closure,
      planBytes: PLAN_BYTES,
      legacyPermitted: true,
    })
    expect(result.ok).toBe(false)
    expect(result.fallback).toBe(false)
    expect(result.error.code).toBe('CLARIFICATION_CLOSURE_INVALID')
  })

  it('never falls back when an unknown-schema closure is present, even with the legacy switch', () => {
    const result = consumeClarificationClosure({
      present: true,
      closure: { ...closed(), schema_version: 'qa-clarification-closure/v0' },
      planBytes: PLAN_BYTES,
      legacyPermitted: true,
    })
    expect(result.ok).toBe(false)
    expect(result.fallback).toBe(false)
    expect(result.error.code).toBe('CLARIFICATION_CLOSURE_INVALID')
  })

  it('fails closed on unresolved status even with the legacy switch', () => {
    const result = consumeClarificationClosure({
      present: true,
      closure: { ...closed(), status: 'unresolved' },
      planBytes: PLAN_BYTES,
      legacyPermitted: true,
    })
    expect(result.ok).toBe(false)
    expect(result.fallback).toBe(false)
    expect(result.error.code).toBe('CLARIFICATION_CLOSURE_UNCLOSED')
  })

  it('fails closed when plan_sha256 does not match the plan bytes', () => {
    const result = consumeClarificationClosure({
      present: true,
      closure: closed(),
      planBytes: Buffer.from('# other plan\n'),
      legacyPermitted: false,
    })
    expect(result.error.code).toBe('CLARIFICATION_CLOSURE_DIGEST_MISMATCH')
    expect(result.fallback).toBe(false)
  })

  it('fails closed when a present sidecar digest does not match the closure', () => {
    const result = consumeClarificationClosure({
      present: true,
      closure: closed(),
      planBytes: PLAN_BYTES,
      sidecarClarificationSha256: 'a'.repeat(64),
      legacyPermitted: false,
    })
    expect(result.error.code).toBe('CLARIFICATION_CLOSURE_DIGEST_MISMATCH')
    expect(result.fallback).toBe(false)
  })

  it('accepts a closed closure whose plan and optional sidecar digests match', () => {
    const closure = closed()
    const result = consumeClarificationClosure({
      present: true,
      closure,
      planBytes: PLAN_BYTES,
      sidecarClarificationSha256: clarificationDigest([]),
      legacyPermitted: false,
    })
    expect(result).toMatchObject({ ok: true, fallback: false })
    expect(result.closure.clarification_sha256).toBe(closure.clarification_sha256)
  })
})
